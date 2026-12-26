import { useContext } from 'react';
import ReactMarkdown, { type Components, type Options } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { replaceWikiLinks } from '../../shared/wikilinks';
import { AppContext } from '@/app-context';
import { EntityLink } from '@/components/EntityLink';
import { cn } from '@/lib/utils';

const ENTITY_SCHEME = 'entity:';

/** `[[id]]` as an entity link (name, icon, health); plain text outside the app. */
function EntityRef({ id }: { id: string }) {
  const app = useContext(AppContext);
  if (!app) return <span className="font-mono">{id}</span>;
  return <EntityLink id={id} showIcon={false} />;
}

/** Only absolute http(s) links survive; everything else (javascript:, data:, relative) is dropped. */
export function safeUrl(url: string): string {
  try {
    const u = new URL(url);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : '';
  } catch {
    return '';
  }
}

const components: Components = {
  a: ({ href, children }) =>
    href?.startsWith(ENTITY_SCHEME) ? (
      <EntityRef id={href.slice(ENTITY_SCHEME.length)} />
    ) : href ? (
      <a href={href} target="_blank" rel="noopener noreferrer nofollow">
        {children}
      </a>
    ) : (
      <span>{children}</span>
    ),
  // No remote images: they would be third-party requests. Show the link instead.
  img: ({ src, alt }) => {
    const href = typeof src === 'string' ? safeUrl(src) : '';
    return href ? (
      <a href={href} target="_blank" rel="noopener noreferrer nofollow">
        {alt || href}
      </a>
    ) : (
      <span>{alt}</span>
    );
  },
};

/** Entity links survive as `entity:<id>`; other links must be absolute http(s). */
const transformUrl = (url: string) =>
  url.startsWith(ENTITY_SCHEME) && /^entity:[a-z0-9-]+$/.test(url) ? url : safeUrl(url);

const linkEntities = (text: string, inline = false) =>
  replaceWikiLinks(text, (id) => `[${id}](${ENTITY_SCHEME}${id})`, { inline });

/** Markdown from the data files. Raw HTML is never rendered; `[[id]]` links to an entity. */
export function Markdown({ children, className }: { children?: string; className?: string }) {
  if (!children) return null;
  return (
    <div className={cn('markdown text-sm', className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        skipHtml
        urlTransform={transformUrl}
        components={components}
      >
        {linkEntities(children)}
      </ReactMarkdown>
    </div>
  );
}

/** Remark plugin: turn off markdown constructs by name, so their characters stay plain text. */
function remarkDisable(this: { data: () => object }, names: string[]) {
  const data = this.data() as { micromarkExtensions?: object[] };
  (data.micromarkExtensions ??= []).push({ disable: { null: names } });
}

/** Block syntax ("1. x", "# x") and HTML ("<name>") are text when the result must be one line. */
const NOT_INLINE = [
  'blockQuote',
  'codeFenced',
  'codeIndented',
  'definition',
  'headingAtx',
  'htmlFlow',
  'htmlText',
  'list',
  'thematicBreak',
];
const NOT_CODE = [
  ...NOT_INLINE,
  'attention',
  'autolink',
  'characterEscape',
  'characterReference',
  'hardBreakEscape',
  'labelStartImage',
  'labelStartLink',
];

const INLINE_PLUGINS: Options['remarkPlugins'] = [remarkGfm, [remarkDisable, NOT_INLINE]];
const CODE_PLUGINS: Options['remarkPlugins'] = [[remarkDisable, NOT_CODE]];

const inlineComponents: Components = { ...components, p: ({ children }) => <>{children}</> };
const unlinkedComponents: Components = {
  ...inlineComponents,
  a: ({ children }) => <span>{children}</span>,
  img: ({ alt }) => <span>{alt}</span>,
};

/**
 * Markdown on one line, for headers, table cells and chips: emphasis, code and links, no blocks.
 * `links={false}` is for text that is itself inside a link.
 */
export function InlineMarkdown({
  children,
  className,
  links = true,
}: {
  children?: string;
  className?: string;
  links?: boolean;
}) {
  if (!children) return null;
  return (
    <span className={cn('markdown-inline', className)}>
      <ReactMarkdown
        remarkPlugins={INLINE_PLUGINS}
        skipHtml
        urlTransform={transformUrl}
        components={links ? inlineComponents : unlinkedComponents}
      >
        {linkEntities(oneLine(children), true)}
      </ReactMarkdown>
    </span>
  );
}

/**
 * Text that is not markdown but may quote code in backticks (names, commands, messages). Only the
 * code spans are formatted; `*`, `\`, `<x>` and the rest stay exactly as written.
 */
export function CodeText({ children, className }: { children?: string; className?: string }) {
  if (!children) return null;
  // Most names have no code; lists show hundreds of them.
  if (!children.includes('`')) return <span className={className}>{children}</span>;
  return (
    <span className={cn('markdown-inline', className)}>
      <ReactMarkdown
        remarkPlugins={CODE_PLUGINS}
        skipHtml
        urlTransform={transformUrl}
        components={unlinkedComponents}
      >
        {oneLine(children)}
      </ReactMarkdown>
    </span>
  );
}

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();
