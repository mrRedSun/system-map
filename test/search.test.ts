import { describe, expect, it } from 'vitest';
import { buildModel } from '../src/server/model/build.js';
import { indexModel } from '../src/web/lib/model-index.js';
import { buildSearchIndex, search } from '../src/web/search/search.js';
import { exampleFiles, yaml } from './helpers.js';

const docs = buildSearchIndex(indexModel(buildModel(exampleFiles()).model));
const ids = (q: string) => search(docs, q).map((h) => h.doc.id);

describe('search', () => {
  it('ranks exact and prefix id/name matches first', () => {
    expect(ids('wiki')[0]).toBe('wiki');
    expect(ids('Jellyfin')[0]).toBe('jellyfin');
  });

  it('finds IPs, ports, hostnames, paths and notes, with a snippet', () => {
    expect(ids('10.10.0.53')).toContain('ct-dns');
    expect(ids('8096')).toContain('jellyfin');
    expect(ids('photos.example.net')).toContain('route-photos');
    expect(ids('/opt/stacks')).toContain('vm-docker');
    const hit = search(docs, 'TOTP').find((h) => h.doc.id === 'authelia');
    expect(hit?.snippet).toMatch(/TOTP/);
  });

  it('requires every token', () => {
    expect(ids('jellyfin 8096')[0]).toBe('jellyfin');
    expect(ids('jellyfin 9999')).toEqual([]);
    expect(ids('   ')).toEqual([]);
  });

  it('strips prose [[id]] brackets in snippets but keeps [[id]] inside code spans literal', () => {
    const customModel = buildModel([
      {
        name: 'a.yaml',
        text: yaml`
          version: 1
          nodes:
            - { id: pve, kind: host }
          procedures:
            - id: proc-triage
              title: Triage
              body: 'Check [[pve]] and add \`[[dismiss]]\` entry.'
        `,
      },
    ]).model;
    const customDocs = buildSearchIndex(indexModel(customModel));
    const hit = search(customDocs, 'dismiss').find((h) => h.doc.id === 'proc-triage');
    expect(hit?.snippet).toBe('body: Check pve and add `[[dismiss]]` entry.');
  });
});
