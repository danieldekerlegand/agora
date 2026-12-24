import { KCB_MANIFEST_EXTENSION_URI, parseManifest } from '@agora/schemas';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { findCapabilityPath, type CapabilityPath, type PathQuery } from './path.ts';
import {
  findCapabilityPathIndexed,
  forcePureTsFallback,
  isNativeIndexActive,
} from './path-index.ts';
import { createRegistry, type Registration } from './registry.ts';
import goldenData from './fixtures/golden-paths.json';

/** The shape of `golden-paths.json` — captured from the retired TS `findCapabilityPath` (US-1). */
interface GoldenFile {
  description: string;
  cases: {
    name: string;
    registrations: Registration[];
    query: PathQuery;
    expected: CapabilityPath | null;
  }[];
}

const golden = goldenData as unknown as GoldenFile;

describe('golden parity fixtures', () => {
  it('captured at least the ecosystem set plus a synthetic multi-hop chain', () => {
    expect(golden.cases.length).toBeGreaterThanOrEqual(10);
    expect(golden.cases.map((c) => c.name)).toContain(
      'synthetic four-hop chain, priced final hop wins',
    );
  });

  // The retired TS path is the baseline the golden fixtures were captured from, so this both
  // guards the fixtures against silent corruption and pins the fallback engine to them.
  describe.each(golden.cases)('$name', ({ registrations, query, expected }) => {
    it('the pure-TS findCapabilityPath reproduces the recorded CapabilityPath', () => {
      expect(findCapabilityPath(registrations, query) ?? null).toEqual(expected);
    });

    it('the binding shim returns the identical CapabilityPath', () => {
      expect(findCapabilityPathIndexed(registrations, query) ?? null).toEqual(expected);
    });
  });
});

describe('source-first fallback — native absent (US-5)', () => {
  // Force the pure-TS branch regardless of whether an addon was built on this machine, then prove
  // it reproduces every golden CapabilityPath byte-for-byte — so `import '@agora/registry'` and its
  // ./src/index.ts exports never fail or diverge when no native/wasm artifact is present.
  beforeEach(() => forcePureTsFallback(true));
  afterEach(() => forcePureTsFallback(false));

  it('serves the pure-TS fallback, not the native index', () => {
    expect(isNativeIndexActive()).toBe(false);
  });

  describe.each(golden.cases)('$name', ({ registrations, query, expected }) => {
    it('the forced fallback returns the identical CapabilityPath', () => {
      expect(findCapabilityPathIndexed(registrations, query) ?? null).toEqual(expected);
    });
  });
});

describe('binding shim', () => {
  it('runs whether or not a native artifact was built — source-first never fails to import', () => {
    // No assertion on which backend answered: the point is the call resolves either way. When the
    // artifact is absent (the default gate) the pure-TS fallback serves; when present, the addon.
    const answer = findCapabilityPathIndexed([], { from: {}, to: {} });
    expect(answer).toBeUndefined();
    expect(typeof isNativeIndexActive()).toBe('boolean');
  });

  it('plans the same path as the fallback over a card with 0.5 fields and an unknown plane', () => {
    const registry = createRegistry();
    registry.register({
      kcb_version: '0.5.9',
      identity: 'sample:agent:composer',
      endpoints: { mcp: 'http://composer.example/mcp' },
      capabilities: [
        {
          name: 'compose',
          version: '2.0.0',
          binding: { tool: 'compose_2', endpoint: 'http://composer.example/mcp/v2' },
          inputs: [
            { plane: 'haptic', channels: 2 },
            { plane: 'knowledge', shape: 'mood', payload_schema_id: 'sha256-aa' },
          ],
          outputs: [{ plane: 'media', media_types: ['audio/midi'], schema_id: 'sha256-bb' }],
        },
      ],
    });
    const query: PathQuery = { from: { plane: 'knowledge' }, to: { plane: 'media' } };
    const plan = registry.path(query);
    expect(plan).toEqual(findCapabilityPath(registry.list(), query));
    expect(plan?.steps[0]?.endpoint).toBe('http://composer.example/mcp/v2');
  });

  it('indexes a card written to KCB §2, and says which tool each major is', () => {
    const registry = createRegistry();
    const entry = (version: string, tool: string, media: string) => ({
      name: 'compose',
      version,
      binding: { tool },
      inputs: [{ plane: 'knowledge', shape: 'mood' }],
      outputs: [{ plane: 'media', media_types: [media] }],
    });
    registry.register(
      parseManifest({
        name: 'orchestrator:agent:composer',
        supported_interfaces: [{ url: 'https://c.example/a2a', protocol_binding: 'JSONRPC' }],
        capabilities: {
          extensions: [
            {
              uri: KCB_MANIFEST_EXTENSION_URI,
              params: {
                kcb_version: '0.5.9',
                mcp: 'https://c.example/mcp',
                capabilities: [
                  entry('1.2.0', 'compose', 'audio/midi'),
                  entry('2.0.0', 'compose_2', 'audio/wav'),
                ],
              },
            },
          ],
        },
      }),
    );
    const [match] = registry.find({ capability: 'compose' });
    expect(match?.capabilities.map((c) => [c.tool, c.endpoint])).toEqual([
      ['compose', 'https://c.example/mcp'],
      ['compose_2', 'https://c.example/mcp'],
    ]);
    const query: PathQuery = {
      from: { plane: 'knowledge' },
      to: { plane: 'media', mediaType: 'audio/wav' },
    };
    const plan = registry.path(query);
    expect(plan).toEqual(findCapabilityPath(registry.list(), query));
    expect(plan?.steps.map((step) => step.tool)).toEqual(['compose_2']);
  });

  it.each([[{ mcp: 'http://p/mcp', a2a: 'http://p/a2a' }], [{ a2a: 'http://p/a2a' }]])(
    'dials an entry bound only by tool as the fallback does, served at %j',
    (endpoints) => {
      const registry = createRegistry();
      registry.register({
        kcb_version: '0.5.9',
        identity: 'sample:agent:composer',
        endpoints,
        capabilities: [
          {
            name: 'compose',
            endpoint: 'http://p/v1',
            binding: { tool: 'compose_2' },
            inputs: [{ plane: 'knowledge' }],
            outputs: [{ plane: 'media', media_types: ['audio/wav'] }],
          },
        ],
      });
      const query: PathQuery = { from: { plane: 'knowledge' }, to: { plane: 'media' } };
      const plan = registry.path(query);
      expect(plan).toEqual(findCapabilityPath(registry.list(), query));
      expect(plan?.steps[0]?.endpoint).toBe('mcp' in endpoints ? endpoints.mcp : undefined);
    },
  );

  // CI builds the addon and sets the flag, so there the parity cases above are known to have run
  // against the Rust index rather than against the fallback standing in for it.
  it.runIf(process.env.AGORA_REQUIRE_NATIVE_INDEX === '1')('is served by the native index', () => {
    expect(isNativeIndexActive()).toBe(true);
  });
});
