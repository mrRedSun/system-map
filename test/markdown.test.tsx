import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { buildModel } from '../src/server/model/build.js';
import { AppContext } from '../src/web/app-context.js';
import { CodeText, InlineMarkdown, Markdown, safeUrl } from '../src/web/components/Markdown.js';
import { backRefs, indexModel } from '../src/web/lib/model-index.js';
import { yaml } from './helpers.js';

const html = (md: string) => renderToStaticMarkup(<Markdown>{md}</Markdown>);

const { model: testModel } = buildModel([
  {
    name: 'a.yaml',
    text: yaml`
      version: 1
      nodes:
        - { id: pve, kind: host, name: Proxmox }
      services:
        - { id: svc-traefik, name: Traefik, node: pve, kind: container }
    `,
  },
]);

const appHtml = (node: React.ReactNode) =>
  renderToStaticMarkup(
    <AppContext.Provider
      value={{
        model: testModel,
        index: indexModel(testModel),
        backRefs: backRefs(testModel),
        location: { view: 'wiki' },
        navigate: () => undefined,
        hrefFor: (id) => `#/n/${id}`,
        healthOf: () => undefined,
      }}
    >
      {node}
    </AppContext.Provider>,
  );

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

  it('keeps [[id]] literal inside inline code and fenced code blocks while linking prose refs', () => {
    const inlineCode = appHtml(
      <Markdown>{'(`[[dismiss]]`: app, id, reason) and `[[pve]]`'}</Markdown>,
    );
    expect(inlineCode).toContain('<code>[[dismiss]]</code>');
    expect(inlineCode).toContain('<code>[[pve]]</code>');
    expect(inlineCode).not.toContain('<a ');

    const mixed = appHtml(
      <Markdown>{'See [[pve]] and `[[dismiss]]` and [[svc-traefik]]'}</Markdown>,
    );
    expect(mixed).toContain('href="#/n/pve"');
    expect(mixed).toContain('href="#/n/svc-traefik"');
    expect(mixed).toContain('<code>[[dismiss]]</code>');

    const multiTick = appHtml(<Markdown>{'Use `` `[[foo]]` `` then [[pve]]'}</Markdown>);
    expect(multiTick).toContain('<code>`[[foo]]`</code>');
    expect(multiTick).toContain('href="#/n/pve"');

    const fenced = appHtml(
      <Markdown>
        {[
          '```toml',
          '[[dismiss]]',
          '```',
          '',
          '~~~toml',
          '[[pve]]',
          '~~~',
          '',
          'Restart [[svc-traefik]].',
        ].join('\n')}
      </Markdown>,
    );
    expect(fenced).toContain('[[dismiss]]');
    expect(fenced).toContain('[[pve]]');
    expect(fenced).not.toContain('href="#/n/pve"');
    expect(fenced).not.toContain('href="#/n/dismiss"');
    expect(fenced).toContain('href="#/n/svc-traefik"');
  });

  it('does not let unmatched backticks suppress [[id]] links after them', () => {
    const single = appHtml(<Markdown>{'Stray ` backtick then [[pve]]'}</Markdown>);
    expect(single).toContain('href="#/n/pve"');

    const doubleBeforeCode = appHtml(
      <Markdown>{'Unmatched `` then `[[dismiss]]` and [[svc-traefik]]'}</Markdown>,
    );
    expect(doubleBeforeCode).toContain('<code>[[dismiss]]</code>');
    expect(doubleBeforeCode).toContain('href="#/n/svc-traefik"');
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

  it('InlineMarkdown leaves [[id]] literal in code spans and links prose refs after unmatched backticks', () => {
    const out = appHtml(
      <InlineMarkdown>{'See [[pve]] and `[[dismiss]]` and `` `[[foo]]` ``'}</InlineMarkdown>,
    );
    expect(out).toContain('href="#/n/pve"');
    expect(out).toContain('<code>[[dismiss]]</code>');
    expect(out).toContain('<code>`[[foo]]`</code>');

    const unmatched = appHtml(
      <InlineMarkdown>{'```unmatched and [[svc-traefik]]'}</InlineMarkdown>,
    );
    expect(unmatched).toContain('href="#/n/svc-traefik"');
  });

  it('CodeText formats only code spans', () => {
    const out = renderToStaticMarkup(<CodeText>{'`x` *.a *.b C:\\_d &amp; [e](f)'}</CodeText>);
    expect(out).toContain('<code>x</code> *.a *.b C:\\_d &amp;amp; [e](f)');
  });
});
