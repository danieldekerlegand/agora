import { describe, expect, it } from 'vitest';

import { ManifestError, SPEC_VERSIONS, type CapabilityManifest } from '@agora/schemas';

import { createRegistry, type CapabilityRegistry } from './index.ts';
import {
  COMPOSER,
  DESCRIBER,
  NARRATOR,
  PREMIUM_RENDERER,
  RENDERER,
  UNPRICED_RENDERER,
  WORLD_EXPORT,
} from './fixtures/providers.ts';

function indexed(...manifests: unknown[]): CapabilityRegistry {
  const registry = createRegistry();
  for (const manifest of manifests) registry.register(manifest);
  return registry;
}

describe('registering manifests (KCB §3 population)', () => {
  it('indexes a manifest and hands back the address to dial', () => {
    const registry = indexed(COMPOSER);
    expect(registry.address(COMPOSER.identity)).toEqual({
      identity: 'orchestrator:agent:composer',
      endpoints: COMPOSER.endpoints,
    });
    expect(registry.list().map((r) => r.identity)).toEqual([COMPOSER.identity]);
  });

  it('records how the manifest arrived, and in what order', () => {
    const registry = createRegistry();
    const first = registry.register(COMPOSER);
    const second = registry.register(RENDERER, { source: 'pull' });
    expect([first.sequence, second.sequence]).toEqual([1, 2]);
    expect([first.source, second.source]).toEqual(['push', 'pull']);
  });

  it('treats the provider as authoritative: re-registering replaces, never merges', () => {
    const registry = indexed(COMPOSER);
    const withdrawn = { ...COMPOSER, capabilities: [] };
    const again = registry.register(withdrawn);
    expect(registry.get(COMPOSER.identity)?.manifest.capabilities).toEqual([]);
    // A redeploy is the same provider, so it keeps its place in the index.
    expect(again.sequence).toBe(1);
    expect(registry.list()).toHaveLength(1);
  });

  it('stores the manifest verbatim, insulated from both sides', () => {
    const mutable = structuredCloneish(COMPOSER);
    const registry = createRegistry();
    const registration = registry.register(mutable);
    mutable.identity = 'orchestrator:agent:impostor';
    expect(registration.manifest.identity).toBe('orchestrator:agent:composer');
    expect(() => {
      (registration.manifest as { identity: string }).identity = 'orchestrator:agent:impostor';
    }).toThrow();
  });

  it('refuses anything that is not a readable KCB manifest', () => {
    const registry = createRegistry();
    expect(() => registry.register({ kcb_version: SPEC_VERSIONS.kcb })).toThrow(ManifestError);
    expect(registry.list()).toEqual([]);
  });

  it('drops a provider on request — the index is a cache, not the source of truth', () => {
    const registry = indexed(COMPOSER);
    expect(registry.remove(COMPOSER.identity)).toBe(true);
    expect(registry.remove(COMPOSER.identity)).toBe(false);
    expect(registry.address(COMPOSER.identity)).toBeUndefined();
  });
});

describe('find (KCB §3)', () => {
  it('finds by capability name', () => {
    const registry = indexed(COMPOSER, NARRATOR, RENDERER);
    const matches = registry.find({ capability: 'narrate' });
    expect(matches.map((m) => m.identity)).toEqual([NARRATOR.identity]);
    expect(matches[0]?.capabilities[0]?.endpoint).toBe('https://analyzer.example/mcp');
  });

  it('finds by port, in the direction asked for', () => {
    const registry = indexed(COMPOSER, RENDERER, DESCRIBER);
    expect(registry.find({ produces: { mediaType: 'audio/midi' } }).map((m) => m.identity)).toEqual([
      COMPOSER.identity,
    ]);
    expect(registry.find({ consumes: { mediaType: 'audio/midi' } }).map((m) => m.identity)).toEqual([
      RENDERER.identity,
    ]);
  });

  it('finds by plane, across the planes a capability spans', () => {
    const registry = indexed(COMPOSER, DESCRIBER);
    expect(registry.find({ plane: 'entity' }).map((m) => m.identity)).toEqual([DESCRIBER.identity]);
    expect(registry.find({ plane: 'media' }).map((m) => m.identity)).toEqual([COMPOSER.identity]);
  });

  it('finds by world (delta J)', () => {
    const registry = indexed(NARRATOR, RENDERER);
    expect(registry.find({ world: 'alderforest' }).map((m) => m.identity)).toEqual([
      NARRATOR.identity,
    ]);
    expect(registry.find({ world: 'consensus-reality' })).toEqual([]);
  });

  it('conjoins its clauses', () => {
    const registry = indexed(NARRATOR);
    expect(registry.find({ world: 'alderforest', produces: { mediaType: 'audio/wav' } })).toHaveLength(1);
    expect(registry.find({ world: 'alderforest', produces: { mediaType: 'video/mp4' } })).toEqual([]);
  });

  it('lists every provider for an empty query', () => {
    const registry = indexed(COMPOSER, RENDERER);
    expect(registry.find()).toHaveLength(2);
  });

  it('answers with addresses — never with a way to invoke through the registry', () => {
    const match = indexed(RENDERER).find({ capability: 'render' })[0];
    expect(match?.address.endpoints.mcp).toBe('https://composer.example/mcp');
    // ADR-0001 decision 3: a capability endpoint is dialed by the caller, directly.
    expect(match?.capabilities[0]?.endpoint).toBe('https://composer.example/mcp/render');
    expect(Object.keys(match ?? {})).not.toContain('invoke');
  });
});

describe('ranking (KCB §3 delta K)', () => {
  it('prefers the zero-cost route', () => {
    const registry = indexed(PREMIUM_RENDERER, RENDERER);
    const matches = registry.find({ capability: 'render' });
    expect(matches.map((m) => m.identity)).toEqual([RENDERER.identity, PREMIUM_RENDERER.identity]);
    expect(matches[0]?.estUnits).toBe(0);
    expect(matches[0]?.capabilities[0]?.tier).toBe('local');
  });

  it('ranks an unpriced capability last — unknown is not free', () => {
    const registry = indexed(UNPRICED_RENDERER, PREMIUM_RENDERER);
    expect(registry.find({ capability: 'render' }).map((m) => m.identity)).toEqual([
      PREMIUM_RENDERER.identity,
      UNPRICED_RENDERER.identity,
    ]);
  });
});

describe('providers with ports but no named capability', () => {
  it('are discoverable and dialable', () => {
    const registry = indexed(WORLD_EXPORT);
    const matches = registry.find({ produces: { dialect: 'grounding-only' } });
    expect(matches.map((m) => m.identity)).toEqual([WORLD_EXPORT.identity]);
    expect(matches[0]?.capabilities).toEqual([]);
    expect(matches[0]?.unpriced).toBe(true);
  });

  it('never answer a capability-name query', () => {
    expect(indexed(WORLD_EXPORT).find({ capability: 'export' })).toEqual([]);
  });
});

/** A structural copy that keeps the manifest mutable, for the tamper test above. */
function structuredCloneish<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * The KCB §4.3a effect class, as a *discovery* concern.
 *
 * AP-1's finding — the reason koine folded §4.3 at all — is that *"two capabilities identical
 * on every indexed field differ by permanence, and cost ranking prefers the irreversible one."*
 * A declaration that stops at the provider's card does not answer it; the caller has to be able
 * to read the class off the match it is about to dial. So the registry projects it — and only
 * projects it.
 */
describe('effect class (KCB §4.3a)', () => {
  /** Two capabilities alike on every indexed field, differing only by permanence. */
  const TWO_FACED: CapabilityManifest = {
    kcb_version: SPEC_VERSIONS.kcb,
    identity: 'analyzer:agent:two-faced',
    endpoints: { a2a: 'https://two-faced.example/.well-known/agent-card.json' },
    capabilities: [
      {
        name: 'publish',
        effect: { reversibility: 'irreversible', visibility: 'external' },
        inputs: [{ plane: 'knowledge', dialect: 'grounding-only' }],
        cost: { tier: 'free', est_units: 0 },
      },
      {
        name: 'draft',
        effect: { reversibility: 'none', visibility: 'internal' },
        inputs: [{ plane: 'knowledge', dialect: 'grounding-only' }],
        cost: { tier: 'free', est_units: 0 },
      },
    ],
  };

  it('hands the declared class back on the match, so a caller can tell them apart', () => {
    const matches = indexed(TWO_FACED).find({ consumes: { dialect: 'grounding-only' } });
    const byName = new Map(matches[0]?.capabilities.map((c) => [c.name, c.effect]));
    expect(byName.get('publish')).toEqual({
      reversibility: 'irreversible',
      visibility: 'external',
    });
    expect(byName.get('draft')).toEqual({ reversibility: 'none', visibility: 'internal' });
  });

  it('leaves an undeclared class absent rather than filling one in', () => {
    // §4.3a reads an absent `effect` as `unknown`, never as harmless — so the registry must not
    // invent a benign default here. Only the *caller* decides what unknown costs it, and every
    // posture that gates on class refuses it.
    const matches = indexed(COMPOSER).find({ capability: 'compose' });
    expect(matches[0]?.capabilities[0]?.effect).toBeUndefined();
  });

  it('does not rank on it — §4.3b states no total order over classes', () => {
    // Both are free, so cost separates nothing and only declaration order is left. If the class
    // were a ranking key the irreversible one would move; AP-4 records that supplying an order
    // here silently discards one of two ordinary rules, so there is none to apply.
    const matches = indexed(TWO_FACED).find({ consumes: { dialect: 'grounding-only' } });
    expect(matches[0]?.capabilities.map((c) => c.name)).toEqual(['publish', 'draft']);
  });
});
