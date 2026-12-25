import {
  assertPackEgress,
  bridgedProjectsOf,
  filterPackForEgress,
  RegistryError,
  RELATION_REGISTRY,
} from '@agora/schemas';
import { KOINE_PREDICATE_MAPPING, KOINE_VOCABULARY } from '@agora/schemas/fixtures';
import { describe, expect, it } from 'vitest';

import {
  loadRelationRegistry,
  loadRelationVocabulary,
  RegistryFetchError,
  type RegistryFetch,
} from './relation-registry.ts';

const BASE = 'https://koine.example';
const MAPPINGS = 'https://deployment.example/bridge/predicate-mapping.json';

/**
 * koine's vocabulary and a deployment's mapping, each from its own host. koine answers 404 for
 * anything it does not publish, as it does for a mapping. `overrides` replaces or adds a file by
 * its address, which is how a test poses a registry the loader must refuse.
 */
function serving(overrides: Record<string, string> = {}): [RegistryFetch, string[]] {
  const files = new Map<string, string>([
    [MAPPINGS, JSON.stringify(KOINE_PREDICATE_MAPPING)],
    ...KOINE_VOCABULARY.map((file) => [`${BASE}/${file.path}`, file.text] as [string, string]),
    ...Object.entries(overrides),
  ]);
  const urls: string[] = [];
  const fetch: RegistryFetch = (url) => {
    urls.push(url);
    const body = files.get(url);
    return Promise.resolve(
      body === undefined
        ? { ok: false, status: 404, text: () => Promise.resolve('') }
        : { ok: true, status: 200, text: () => Promise.resolve(body) },
    );
  };
  return [fetch, urls];
}

/** The registry document with one edit, serialized as it would arrive off the wire. */
function doctored(edit: (draft: Record<string, unknown>) => void): string {
  const draft = JSON.parse(JSON.stringify(KOINE_PREDICATE_MAPPING)) as Record<string, unknown>;
  edit(draft);
  return JSON.stringify(draft);
}

const KOINE_URLS = [
  `${BASE}/registry/relations.tsv`,
  `${BASE}/registry/relations/cinematography.tsv`,
  `${BASE}/registry/relations/eval.tsv`,
  `${BASE}/registry/relations/media.tsv`,
  `${BASE}/registry/relations/social.tsv`,
];

describe('loadRelationVocabulary', () => {
  it('loads every relation koine publishes, and asks for nothing else', async () => {
    const [fetch, urls] = serving();
    const vocabulary = await loadRelationVocabulary(`${BASE}/`, { fetch });
    expect(urls).toEqual(KOINE_URLS);
    expect(vocabulary.relation('eval:verdict_of')?.arity).toBe(2);
    expect(vocabulary.signature('soc:parent_of')).toBe(
      'soc:parent_of · 2 · parent|child · id|id · false',
    );
    expect(vocabulary.relation('soc:befriends')).toBeUndefined();
  });

  it('reports a failed fetch as a RegistryFetchError naming the url', async () => {
    const [fetch] = serving();
    await expect(loadRelationVocabulary(`${BASE}/wrong`, { fetch })).rejects.toMatchObject({
      name: 'RegistryFetchError',
      url: `${BASE}/wrong/registry/relations.tsv`,
    });
  });
});

describe('loadRelationRegistry', () => {
  it('fetches the mapping from the deployment and the vocabulary from koine, and nothing else', async () => {
    const [fetch, urls] = serving();
    const registry = await loadRelationRegistry(BASE, MAPPINGS, { fetch });

    expect(urls).toEqual([MAPPINGS, ...KOINE_URLS]);
    expect(registry.document.registryVersion).toBe(RELATION_REGISTRY.version);
    expect(registry.relation('cine:shows')?.arity).toBe(2);
    expect(registry.signature('soc:parent_of')).toBe(
      'soc:parent_of · 2 · parent|child · id|id · false',
    );
    // Not a guess: an unknown relation is a bug in the caller or a stale registry.
    expect(registry.relation('soc:befriends')).toBeUndefined();
    expect(registry.signature('soc:befriends')).toBeUndefined();
  });

  it('indexes every project the served registry declares, and no other', async () => {
    const [fetch] = serving();
    const registry = await loadRelationRegistry(BASE, MAPPINGS, { fetch });
    const bridged = bridgedProjectsOf(registry.document);
    expect(bridged.length).toBeGreaterThan(0);
    for (const project of bridged) {
      expect(registry.entries(project).length).toBeGreaterThan(0);
    }
    // The canonical side hosts the vocabulary rather than bridging into it, so it has no
    // entries — and neither has any name the loaded registry never mentioned.
    expect(registry.entries(registry.document.canonicalProject ?? 'nobody')).toEqual([]);
    expect(registry.entries('a-project-this-registry-never-heard-of')).toEqual([]);
  });

  it('reports a failed fetch as a RegistryFetchError naming the url', async () => {
    const [fetch] = serving({ [`${BASE}/page.html`]: '<html>' });
    const failing = async (url: string, get: RegistryFetch): Promise<unknown> =>
      loadRelationRegistry(BASE, url, { fetch: get }).catch((error: unknown) => error);

    // Two addresses can fail, so each way of failing has to say which one did.
    const down: RegistryFetch = () => Promise.reject(new TypeError('fetch failed'));
    const cutOff: RegistryFetch = () =>
      Promise.resolve({ ok: true, status: 200, text: () => Promise.reject(new TypeError('cut')) });
    for (const [url, get] of [
      [`${BASE}/registry/predicate-mapping.json`, fetch],
      [`${BASE}/page.html`, fetch],
      [MAPPINGS, down],
      [MAPPINGS, cutOff],
    ] as const) {
      const error = await failing(url, get);
      expect(error).toBeInstanceOf(RegistryFetchError);
      expect(error).toMatchObject({ url, message: expect.stringContaining(url) as string });
    }
  });

  it('refuses a registry whose version this build does not speak', async () => {
    const [fetch] = serving({
      [MAPPINGS]: doctored((draft) => {
        draft.registryVersion = '0.2.0';
      }),
    });
    await expect(loadRelationRegistry(BASE, MAPPINGS, { fetch })).rejects.toThrow(RegistryError);
  });

  it('refuses a mapping that keeps its vocabulary somewhere koine does not', async () => {
    const [fetch] = serving({
      [MAPPINGS]: doctored((draft) => {
        (draft.relationRegistry as { core: string }).core = 'vocabulary/relations.tsv';
      }),
    });
    await expect(loadRelationRegistry(BASE, MAPPINGS, { fetch })).rejects.toThrow(/core vocabulary/);

    // A backslash, `?` and `#` all change which address a URL parser ends up at.
    for (const path of ['../mine.tsv', '..\\..\\mine.tsv', 'a?b.tsv', '#.tsv', '%2e%2e.tsv', 'x.tsv?y']) {
      const [elsewhere, urls] = serving({
        [MAPPINGS]: doctored((draft) => {
          (draft.relationRegistry as { domains: string[] }).domains.push(`relations/${path}`);
        }),
      });
      await expect(loadRelationRegistry(BASE, MAPPINGS, { fetch: elsewhere })).rejects.toThrow(
        /koine does not keep/,
      );
      expect(urls).toEqual([MAPPINGS]);
    }
  });

  it('loads a domain the mapping names before this build knows of it', async () => {
    const [fetch] = serving({
      [MAPPINGS]: doctored((draft) => {
        (draft.relationRegistry as { domains: string[] }).domains.push('relations/new.tsv');
      }),
      [`${BASE}/registry/relations/new.tsv`]: (KOINE_VOCABULARY[2]?.text ?? '')
        .replaceAll('eval:', 'new:')
        .replaceAll('\teval\t', '\tnew\t'),
    });
    const registry = await loadRelationRegistry(BASE, MAPPINGS, { fetch });
    expect(registry.relation('new:verdict_of')?.arity).toBe(2);
  });

  it('catches a mapping left naming a relation no served vocabulary declares', async () => {
    // The mapping still names `soc:parent_of`, and with no row for it nothing defines what it
    // means. Caught at load, rather than at claim time by whoever hashes the claim.
    const [fetch] = serving({
      [`${BASE}/registry/relations/social.tsv`]: `${KOINE_VOCABULARY[4]?.text.split('\n')[0]}\n`,
    });
    await expect(loadRelationRegistry(BASE, MAPPINGS, { fetch })).rejects.toThrow(/add it to the TSV/);
  });
});

describe('the egress lookup the loader hands to the §7.2 filter', () => {
  it('classifies a bridged project’s own predicates', async () => {
    const [fetch] = serving();
    const registry = await loadRelationRegistry(BASE, MAPPINGS, { fetch });
    const analyzer = registry.egressFor('analyzer');

    // A user's own files: `shows(asset, X)` is about their footage and never leaves.
    expect(analyzer('shows')).toBe('local-only');
    expect(analyzer('scene')).toBe('local-only');
    expect(analyzer('derived_from')).toBe('exportable');
    // Unmentioned: the registry says nothing, and §7.2's default is the caller's to apply.
    expect(analyzer('invented_predicate')).toBeUndefined();
    // A generated world is `synthetic` TRUST, which is not `local-only` EGRESS — but a real
    // person's data inside it is.
    const insimul = registry.egressFor('insimul');
    expect(insimul('married_to')).toBe('exportable');
    expect(insimul('player_cefr_level')).toBe('local-only');
  });

  it('reports the dialect a consumer would need, on the other axis', async () => {
    const [fetch] = serving();
    const registry = await loadRelationRegistry(BASE, MAPPINGS, { fetch });
    expect(registry.dialectFor('analyzer')('shows')).toBe('horn-safe');
    expect(registry.dialectFor('insimul')('country')).toBe('grounding-only');
    expect(registry.dialectFor('insimul')('rule_applies')).toBe('full-prolog');
  });

  it('closes the producer→consumer loop with koine’s vocabulary and a sample mapping', async () => {
    const [fetch] = serving();
    const registry = await loadRelationRegistry(BASE, MAPPINGS, { fetch });
    const analyzer = registry.egressFor('analyzer');
    const pack = {
      assertions: [
        { id: 'a1', relation: 'shows' },
        { id: 'a2', relation: 'derived_from' },
        { id: 'a3', relation: 'scene' },
      ],
    };

    // A consumer rejects the unfiltered pack, and is told every record that disqualified it.
    expect(() => {
      assertPackEgress(pack, analyzer);
    }).toThrow(/§7.2/);

    // The producer's filter is what should have run first; what it emits then passes.
    const filtered = filterPackForEgress(pack, analyzer);
    // Read off the report, not off the record: `held.record` is a §2 record of unknown section,
    // and which key names one is a property of the section it sat in (agora:83). The report
    // already carries both, so `record.id` here does not compile.
    expect(filtered.withheld.map((held) => [held.section, held.idKey, held.id])).toEqual([
      ['assertions', 'id', 'a1'],
      ['assertions', 'id', 'a3'],
    ]);
    expect(filtered.pack.assertions.map((record) => record.id)).toEqual(['a2']);
    expect(() => {
      assertPackEgress(filtered.pack, analyzer);
    }).not.toThrow();
  });
});
