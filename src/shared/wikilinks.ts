/**
 * `[[id]]` entity links inside markdown fields. The server reports unknown ids; the web app renders
 * them as entity links.
 */
import type { PathSegment } from './paths.js';

export const WIKILINK = /\[\[([a-z0-9]+(?:-[a-z0-9]+)*)\]\]/g;

/** Ids linked from a markdown text, in order of appearance (ignoring code spans and fenced blocks). */
export function wikiLinks(text: string | undefined): string[] {
  if (!text || !text.includes('[[')) return [];
  const ids: string[] = [];
  visitMarkdown(text, (chunk, isCode) => {
    if (isCode) return;
    for (const m of chunk.matchAll(WIKILINK)) ids.push(m[1]!);
  });
  return ids;
}

/**
 * Replace `[[id]]` links in markdown text outside fenced code blocks and inline code spans,
 * leaving code verbatim. Set `inline: true` when block syntax (fences) is disabled.
 */
export function replaceWikiLinks(
  text: string,
  replacer: (id: string) => string,
  options?: { inline?: boolean },
): string {
  if (!text.includes('[[')) return text;
  let out = '';
  const visit = (chunk: string, isCode: boolean) => {
    out += isCode ? chunk : chunk.replace(WIKILINK, (_, id: string) => replacer(id));
  };
  if (options?.inline) visitInline(text, visit);
  else visitMarkdown(text, visit);
  return out;
}

const BQ_PREFIX = /^[ ]{0,3}>[ \t]?/;
const OPEN_BACKTICK_FENCE = /^(?:[ \t]*(?:[-*+]|\d{1,9}[.)])[ \t]+)?[ \t]*(`{3,})[^`]*$/;
const OPEN_TILDE_FENCE = /^(?:[ \t]*(?:[-*+]|\d{1,9}[.)])[ \t]+)?[ \t]*(~{3,}).*$/;
const CLOSE_BACKTICK_FENCE = /^[ \t]*(`{3,})[ \t]*$/;
const CLOSE_TILDE_FENCE = /^[ \t]*(~{3,})[ \t]*$/;
const BLANK_LINE = /^[ \t]*$/;
const ATX_HEADING = /^[ \t]*#{1,6}(?:[ \t]|$)/;
const LIST_ITEM = /^[ \t]*(?:[-*+]|\d{1,9}[.)])(?:[ \t]|$)/;
const THEMATIC_BREAK = /^[ \t]*(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/;

function stripBlockquotes(line: string, maxDepth = Infinity): { depth: number; rest: string } {
  let depth = 0;
  let rest = line;
  while (depth < maxDepth) {
    const m = BQ_PREFIX.exec(rest);
    if (!m) break;
    depth++;
    rest = rest.slice(m[0].length);
  }
  return { depth, rest };
}

/**
 * Split markdown into code and non-code chunks. Recognises CommonMark fenced code blocks
 * (backtick and tilde, including inside blockquotes and lists) and matching-length inline code
 * spans without letting unmatched backticks swallow later prose.
 */
function visitMarkdown(text: string, visit: (chunk: string, isCode: boolean) => void): void {
  let fence: { char: '`' | '~'; len: number; bqDepth: number } | null = null;
  let proseBuf = '';
  let prevBqDepth = 0;

  const flushProse = () => {
    if (!proseBuf) return;
    visitInline(proseBuf, visit);
    proseBuf = '';
  };

  let pos = 0;
  while (pos < text.length) {
    const nl = text.indexOf('\n', pos);
    const lineEnd = nl === -1 ? text.length : nl + 1;
    const line = text.slice(pos, lineEnd);
    const content = line.endsWith('\r\n')
      ? line.slice(0, -2)
      : line.endsWith('\n')
        ? line.slice(0, -1)
        : line;
    pos = lineEnd;

    if (fence) {
      const { depth, rest } = stripBlockquotes(content, fence.bqDepth);
      if (depth === fence.bqDepth) {
        visit(line, true);
        const closeRe = fence.char === '`' ? CLOSE_BACKTICK_FENCE : CLOSE_TILDE_FENCE;
        const closeMatch = closeRe.exec(rest);
        if (closeMatch && closeMatch[1]!.length >= fence.len) fence = null;
        continue;
      }
      // Blockquote ended before a closing fence; re-process this line outside the fence.
      fence = null;
    }

    const { depth, rest } = stripBlockquotes(content);
    const openMatch = OPEN_BACKTICK_FENCE.exec(rest) ?? OPEN_TILDE_FENCE.exec(rest);
    if (openMatch) {
      flushProse();
      visit(line, true);
      fence = {
        char: openMatch[1]![0] as '`' | '~',
        len: openMatch[1]!.length,
        bqDepth: depth,
      };
      prevBqDepth = depth;
      continue;
    }

    if (BLANK_LINE.test(rest)) {
      flushProse();
      visit(line, false);
      prevBqDepth = depth;
      continue;
    }

    const singleLineBlock = ATX_HEADING.test(rest) || THEMATIC_BREAK.test(rest);
    if (depth !== prevBqDepth || singleLineBlock || LIST_ITEM.test(rest)) {
      flushProse();
    }
    proseBuf += line;
    prevBqDepth = depth;
    if (singleLineBlock) flushProse();
  }

  flushProse();
}

/** Split a prose block into non-code and CommonMark inline code spans. */
function visitInline(text: string, visit: (chunk: string, isCode: boolean) => void): void {
  if (!text.includes('`')) {
    visit(text, false);
    return;
  }

  let proseStart = 0;
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '\\' && i + 1 < text.length && (text[i + 1] === '`' || text[i + 1] === '\\')) {
      i += 2;
      continue;
    }
    if (ch !== '`') {
      i++;
      continue;
    }

    let openEnd = i;
    while (openEnd < text.length && text[openEnd] === '`') openEnd++;
    const tickLen = openEnd - i;

    let j = openEnd;
    let closeEnd = -1;
    while (j < text.length) {
      const next = text.indexOf('`', j);
      if (next === -1) break;
      let runEnd = next;
      while (runEnd < text.length && text[runEnd] === '`') runEnd++;
      if (runEnd - next === tickLen) {
        closeEnd = runEnd;
        break;
      }
      j = runEnd;
    }

    if (closeEnd !== -1) {
      if (i > proseStart) visit(text.slice(proseStart, i), false);
      visit(text.slice(i, closeEnd), true);
      i = closeEnd;
      proseStart = closeEnd;
    } else {
      // Unmatched opening backtick string stays literal prose.
      i = openEnd;
    }
  }

  if (proseStart < text.length) visit(text.slice(proseStart), false);
}

/** Markdown fields per section, as paths inside the entity. `notes`, `summary` and `description` apply to all. */
export const MARKDOWN_FIELDS: Record<string, readonly PathSegment[][]> = {
  policies: [['rule'], ['why']],
  procedures: [['body']],
  nodes: [
    ['backup', 'notes'],
    ['firewall', 'notes'],
    ['update', 'notes'],
  ],
  services: [['update', 'notes']],
  backups: [['restore']],
  history: [['rollback']],
  articles: [['body']],
};

export const COMMON_MARKDOWN_FIELDS: readonly PathSegment[][] = [
  ['notes'],
  ['summary'],
  ['description'],
];
