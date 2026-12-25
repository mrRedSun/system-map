import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { buildModel } from '../src/server/model/build.js';
import { AppContext, type AppContextValue } from '../src/web/app-context.js';
import { EntityLink } from '../src/web/components/EntityLink.js';
import { ExpandableView, isCut } from '../src/web/components/ExpandableText.js';
import { fieldLabel } from '../src/web/components/Fields.js';
import { backRefs, indexModel } from '../src/web/lib/model-index.js';
import { DetailPanel } from '../src/web/panel/DetailPanel.js';
import { OverviewTab } from '../src/web/panel/tabs.js';
import { JobsView, ProblemList } from '../src/web/views/views.js';
import { WikiView } from '../src/web/wiki/WikiView.js';
import { yaml } from './helpers.js';

const { model } = buildModel([
  {
    name: 'a.yaml',
    text: yaml`
      version: 1
      meta: { title: Demo, description: 'Edit with \`make map\`.' }
      stacks:
        - { id: stack-media, name: Media stack, summary: Films. }
      nodes:
        - id: box
          kind: host
          name: Box
          os: Linux
          ips: [192.0.2.1]
          summary: Runs \`everything\`.
          description: 'Boots from \`disk-a\`.'
          notes: 'Machine note with \`code\`.'
          features: ['nesting via \`flag=1\`']
        - { id: bare, kind: lxc, parent: box }
      services:
        - id: player
          name: Player
          node: box
          kind: container
          stack: stack-media
          summary: Plays films with \`play\`.
          description: 'Long story about \`transcoding\`.'
          notes: 'App note with \`cache\`.'
        - { id: silent, name: Silent, node: box, kind: container, description: Only a description. }
      jobs:
        - id: tidy
          node: box
          schedule: '*/5 * * * *'
          command: 'run \`tidy\` --glob *.tmp *.bak'
          purpose: 'Removes \`tmp\` files.'
          notifies: 'chat via \`hook\`'
      open_questions:
        - { id: ask-1, question: 'Keep \`x\`?' }
      history:
        - id: change-1
          date: 2026-01-02
          title: Moved the player
          summary: 'Changelog text with \`detail\`.'
    `,
  },
]);
const index = indexModel(model);

const render = (node: React.ReactNode, view: AppContextValue['location']['view'] = 'graph') =>
  renderToStaticMarkup(
    <AppContext.Provider
      value={{
        model,
        index,
        backRefs: backRefs(model),
        location: { view },
        navigate: () => undefined,
        hrefFor: (id) => `#/n/${id}`,
        healthOf: () => undefined,
      }}
    >
      {node}
    </AppContext.Provider>,
  );
const panel = (id: string) => render(<DetailPanel id={id} onClose={() => undefined} />);
const header = (id: string) => /<header.*?<\/header>/s.exec(panel(id))![0];
const overview = (id: string) => render(<OverviewTab id={id} />);
/** Texts in document order. */
const inOrder = (html: string, texts: string[]) => {
  const at = texts.map((t) => html.indexOf(t));
  expect(at).not.toContain(-1);
  expect(at).toEqual([...at].sort((a, b) => a - b));
};

describe('detail panel header', () => {
  it('shows the summary, never the description', () => {
    expect(header('player')).toContain('Plays films with <code>play</code>.');
    expect(header('player')).not.toContain('Long story');
  });

  it('has no subtitle without a summary', () => {
    expect(header('silent')).not.toMatch(/<p[ >]/);
    expect(panel('silent')).toContain('Only a description.');
  });

  it('keeps the changelog text of a history entry in Overview', () => {
    expect(header('change-1')).not.toContain('Changelog');
    expect(overview('change-1')).toContain('Changelog text with <code>detail</code>.');
  });
});

describe('Overview', () => {
  it('orders how it works, facts and notes, without repeating the summary', () => {
    const html = overview('player');
    inOrder(html, ['How it works', '<code>transcoding</code>', '<dl', 'Notes', 'App note']);
    expect(html).not.toContain('Plays films');
  });

  it('links the stack by name', () => {
    expect(overview('player')).toMatch(/<a href="#\/n\/stack-media".*?Media stack/s);
  });

  it('spells acronyms and formats code in lists', () => {
    expect(['os', 'ips', 'vmid', 'url', 'nic_flag', 'memory_mib'].map(fieldLabel)).toEqual([
      'OS',
      'IPs',
      'VMID',
      'URL',
      'NIC flag',
      'memory MiB',
    ]);
    expect(overview('box')).toContain('nesting via <code>flag=1</code>');
  });
});

describe('Show more', () => {
  const view = (cut: boolean, open: boolean) =>
    render(
      <ExpandableView title="Notes" cut={cut} open={open}>
        Text
      </ExpandableView>,
    );

  it('appears only when text is cut off', () => {
    expect(isCut({ scrollHeight: 300, clientHeight: 134 })).toBe(true);
    expect(isCut({ scrollHeight: 134, clientHeight: 134 })).toBe(false);
    expect(view(false, false)).not.toContain('<button');
  });

  it('names what it controls and its state', () => {
    expect(view(true, false)).toMatch(/aria-expanded="false" aria-controls="[^"]+".*Show more/s);
    expect(view(true, false)).toContain('of Notes');
    expect(view(true, true)).toMatch(/aria-expanded="true".*Show less/s);
  });
});

describe('wiki', () => {
  const wiki = (page?: string) => render(<WikiView page={page} />, 'wiki');

  it.each([
    ['player', 'Plays films', '<code>transcoding</code>', '<code>cache</code>'],
    ['box', 'Runs <code>everything', '<code>disk-a</code>', 'Machine note with <code>code</code>'],
  ])('shows summary, how it works and notes of %s in full', (id, summary, how, notes) => {
    const html = wiki(id);
    inOrder(html, [summary, 'How it works</h2>', how, 'Notes</h2>', notes]);
    expect(html).not.toContain('Show more');
  });

  it('has no empty sections or header rows', () => {
    const html = wiki('bare');
    expect(html).not.toMatch(/(How it works|Notes)<\/h2>/);
    expect(html).toMatch(/<table[^>]*aria-label="Facts"><tbody>/);
    expect(html).toMatch(/<th scope="row"[^>]*>Inside<\/th>/);
  });

  it('formats code in the home intro', () => {
    expect(wiki()).toContain('Edit with <code>make map</code>.');
  });
});

describe('tables', () => {
  it('formats code in jobs and keeps the rest of a command as written', () => {
    const html = render(<JobsView />, 'jobs');
    expect(html).toContain('Removes <code>tmp</code> files.');
    expect(html).toContain('run <code>tidy</code> --glob *.tmp *.bak');
    expect(html).toContain('chat via <code>hook</code>');
    expect(html).toContain('*/5 * * * *');
  });

  it('formats code in the names of linked entities', () => {
    expect(render(<EntityLink id="ask-1" />)).toContain('Keep <code>x</code>?');
  });

  it('formats code in problem messages', () => {
    const html = render(
      <ProblemList
        problems={[{ severity: 'error', code: 'yaml', message: '`a_b` has unknown <x> `y`' }]}
      />,
    );
    expect(html).toContain('<code>a_b</code> has unknown &lt;x&gt; <code>y</code>');
  });
});
