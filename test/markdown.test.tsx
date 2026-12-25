import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CodeText, InlineMarkdown, Markdown, safeUrl } from '../src/web/components/Markdown.js';

const html = (md: string) => renderToStaticMarkup(<Markdown>{md}</Markdown>);

describe('Markdown', () => {
  it('renders formatting and safe links', () => {
    const out = html('**bold** and [docs](https://example.net/a?b=1)');
    expect(out).toContain('<strong>bold</strong>');
    expect(out).toContain('href="https://example.net/a?b=1"');
    expect(out).toContain('rel="noopener noreferrer nofollow"');
  });

  it('never renders raw HTML', () => {
    const out = html('<script>alert(1)</script><img src=x onerror=alert(1)><b>x</b>');
    expect(out).not.toMatch(/<script|<img|onerror|<b>/);
  });

  it('drops non-http links and remote images', () => {
    const out = html(
      '[a](javascript:alert(1)) [b](data:text/html,x) [c](/relative) ![pic](https://tracker.example/p.png)',
    );
    expect(out).not.toContain('javascript:');
    expect(out).not.toContain('data:');
    expect(out).not.toContain('href="/relative"');
    expect(out).not.toContain('<img');
    expect(out).toContain('href="https://tracker.example/p.png"');
  });

  it('safeUrl accepts only absolute http(s)', () => {
    expect(safeUrl('https://a.example/')).toBe('https://a.example/');
    expect(safeUrl('HTTP://A.example')).toBe('http://a.example/');
    expect(safeUrl('mailto:x@example.net')).toBe('');
    expect(safeUrl('//evil.example')).toBe('');
  });

  it('renders [[id]] as an entity reference and keeps entity: links from data inert', () => {
    const out = html('See [[sonarr]] and [x](entity:javascript:alert)');
    expect(out).toContain('sonarr');
    expect(out).not.toContain('[[');
    expect(out).not.toContain('javascript');
  });
});

describe('InlineMarkdown and CodeText', () => {
  const inline = (md: string, links = true) =>
    renderToStaticMarkup(<InlineMarkdown links={links}>{md}</InlineMarkdown>);

  it('formats inline and never produces blocks', () => {
    const out = inline('1. `a` **b**\n\n# c\n- d');
    expect(out).toContain('1. <code>a</code> <strong>b</strong> # c - d');
    expect(out).not.toMatch(/<(p|ol|ul|li|h1|div)\b/);
  });

  it('is as strict about links and HTML as Markdown', () => {
    const out = inline('[a](javascript:alert(1)) <img src=x onerror=alert(1)>');
    expect(out).not.toMatch(/<img|<a |javascript/);
  });

  it('can leave links out, for text inside a link', () => {
    expect(inline('[a](https://example.net/) [[sonarr]]', false)).not.toContain('<a');
  });

  it('CodeText formats only code spans', () => {
    const out = renderToStaticMarkup(<CodeText>{'`x` *.a *.b C:\\_d &amp; [e](f)'}</CodeText>);
    expect(out).toContain('<code>x</code> *.a *.b C:\\_d &amp;amp; [e](f)');
  });
});
