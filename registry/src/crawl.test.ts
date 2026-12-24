import {
  embedManifest,
  KCB_MANIFEST_EXTENSION_URI,
  parseManifestBody,
  SPEC_VERSIONS,
} from '@agora/schemas';
import { describe, expect, it } from 'vitest';

import {
  AGENT_CARD_PATH,
  agentCardUrl,
  CrawlError,
  createRegistry,
  PROVIDER_ROUTER_IDENTITY,
  registerFromWellKnown,
  registerProviderRouter,
  type ManifestFetch,
} from './index.ts';
import { COMPOSER } from './fixtures/providers.ts';
import ROUTER_MANIFEST from './fixtures/provider-router.manifest.json';
import TRANSLATION_CARD from './fixtures/translation.card.json';
import ROUTER_SESSION from '../../console/src/fixtures/provider-router.session.json';

const ROUTER_CARD: unknown = ROUTER_SESSION.card;

/**
 * The router's card is the one the real service serves with no keys and no local servers,
 * out of the session the console captured from it; both routers' suites re-assert it. So these tests
 * index the router the registry will actually meet, not a hand-written idea of it.
 */
function serving(body: unknown, { ok = true, status = 200 } = {}): [ManifestFetch, string[]] {
  const urls: string[] = [];
  const fetch: ManifestFetch = (url) => {
    urls.push(url);
    return Promise.resolve({ ok, status, json: () => Promise.resolve(body) });
  };
  return [fetch, urls];
}

/** A card for a provider with no captured one of its own. */
function cardFor(manifest: unknown): unknown {
  const parsed = parseManifestBody(manifest);
  return embedManifest({ name: parsed.identity }, parsed);
}

describe('crawling a provider’s AgentCard (KCB §3 pull)', () => {
  it('indexes the provider-router as the registry’s first entry', async () => {
    const registry = createRegistry();
    const [fetch] = serving(ROUTER_CARD);
    const registration = await registerProviderRouter(registry, 'https://router.example', {
      fetch,
    });
    expect(registration.identity).toBe(PROVIDER_ROUTER_IDENTITY);
    expect(registration.sequence).toBe(1);
    expect(registration.source).toBe('pull');
    expect(registry.list().map((r) => r.identity)).toEqual([PROVIDER_ROUTER_IDENTITY]);
  });

  it('makes one fetch, of the well-known card, trailing slash or not', async () => {
    const [fetch, urls] = serving(ROUTER_CARD);
    await registerProviderRouter(createRegistry(), 'https://router.example/', { fetch });
    expect(urls).toEqual([`https://router.example${AGENT_CARD_PATH}`]);
    expect(agentCardUrl('https://router.example')).toBe(urls[0]);
  });

  it('defaults to the router’s own bind address', async () => {
    const [fetch, urls] = serving(ROUTER_CARD);
    await registerProviderRouter(createRegistry(), undefined, { fetch });
    expect(urls[0]).toBe(`http://127.0.0.1:8000${AGENT_CARD_PATH}`);
  });

  it('refuses — and does not index — a different provider at the router’s address', async () => {
    const registry = createRegistry();
    const [fetch] = serving(cardFor(COMPOSER));
    await expect(registerProviderRouter(registry, 'https://router.example', { fetch })).rejects.toThrow(
      CrawlError,
    );
    expect(registry.list()).toEqual([]);
  });

  it('keeps the right entry for a provider the wrong address answers for', async () => {
    const registry = createRegistry();
    const composer = registry.register(COMPOSER);
    const [fetch] = serving(cardFor(COMPOSER));
    await expect(
      registerProviderRouter(registry, 'https://router.example', { fetch }),
    ).rejects.toThrow(COMPOSER.identity);
    expect(registry.list()).toEqual([composer]);
  });

  it('indexes agora’s translation service off the card it really serves', async () => {
    const registry = createRegistry();
    const [fetch] = serving(TRANSLATION_CARD);
    await registerFromWellKnown(registry, 'http://127.0.0.1:8790', { fetch });
    expect(registry.list()[0]?.manifest.kcb_version).toBe(SPEC_VERSIONS.kcb);
    const [match] = registry.find({ capability: 'transform' });
    expect(match?.identity).toBe('agora:agent:translation');
    expect(match?.capabilities[0]?.endpoint).toBe('http://127.0.0.1:8790/transform');
  });

  it('takes the identity and address off the card when the manifest omits them (§2)', async () => {
    const registry = createRegistry();
    const { identity, kcb_version, capabilities } = ROUTER_MANIFEST;
    const [fetch] = serving({
      name: identity,
      supported_interfaces: [{ url: 'https://router.example/a2a', protocol_binding: 'JSONRPC' }],
      capabilities: { extensions: [{ uri: KCB_MANIFEST_EXTENSION_URI, params: { kcb_version, capabilities } }] },
    });
    const { address } = await registerFromWellKnown(registry, 'https://router.example', { fetch });
    expect(address).toEqual({ identity, endpoints: { a2a: 'https://router.example/a2a' } });
  });

  it('surfaces a failed fetch as a CrawlError naming the url', async () => {
    const [fetch] = serving(null, { ok: false, status: 503 });
    await expect(
      registerProviderRouter(createRegistry(), 'https://router.example', { fetch }),
    ).rejects.toThrow(/503/);
  });

  it('surfaces an unreachable provider, and a body that is not JSON, the same way', async () => {
    const down: ManifestFetch = () => Promise.reject(new TypeError('connection refused'));
    const html: ManifestFetch = () =>
      Promise.resolve({ ok: true, status: 200, json: () => Promise.reject(new SyntaxError('<!')) });
    for (const fetch of [down, html]) {
      const failure: unknown = await registerFromWellKnown(createRegistry(), 'https://peer.example', {
        fetch,
      }).catch((error: unknown) => error);
      expect(failure).toBeInstanceOf(CrawlError);
      expect((failure as CrawlError).url).toBe(`https://peer.example${AGENT_CARD_PATH}`);
    }
  });

  it('refuses a card with no KCB extension, and the bare manifest KCB 0.5.0 removed', async () => {
    for (const body of [{ name: 'example:agent:plain-a2a' }, ROUTER_MANIFEST]) {
      const registry = createRegistry();
      const [fetch] = serving(body);
      const failure: unknown = await registerFromWellKnown(registry, 'https://peer.example', {
        fetch,
      }).catch((error: unknown) => error);
      expect(failure).toBeInstanceOf(CrawlError);
      expect((failure as Error).message).toMatch(/must carry the KCB manifest extension/);
      expect(registry.list()).toEqual([]);
    }
  });
});

describe('the indexed provider-router', () => {
  async function routerIndex() {
    const registry = createRegistry();
    const [fetch] = serving(ROUTER_CARD);
    await registerProviderRouter(registry, 'https://router.example', { fetch });
    return registry;
  }

  it('is discoverable by capability, with the endpoint to dial directly', async () => {
    const registry = await routerIndex();
    const match = registry.find({ capability: 'generate.text' })[0];
    expect(match?.identity).toBe(PROVIDER_ROUTER_IDENTITY);
    expect(match?.capabilities[0]?.endpoint).toBe(
      'http://127.0.0.1:8000/v1/chat/completions',
    );
  });

  it('advertises its zero-spend tier as a zero-cost route (§3 delta K)', async () => {
    const registry = await routerIndex();
    const match = registry.find({ capability: 'generate.text' })[0];
    expect(match?.estUnits).toBe(0);
    expect(match?.unpriced).toBe(false);
    expect(match?.capabilities[0]?.tier).toBe('placeholder');
  });

  it('is found by the media it produces, for any world', async () => {
    const registry = await routerIndex();
    const speech = registry.find({ produces: { mediaType: 'audio/wav' }, world: 'alderforest' });
    expect(speech.map((m) => m.identity)).toEqual([PROVIDER_ROUTER_IDENTITY]);
    expect(registry.find({ produces: { mediaType: 'video/mp4' } })).toHaveLength(1);
  });

  it('is a one-hop path from a prompt to narration', async () => {
    const registry = await routerIndex();
    const path = registry.path({
      from: { plane: 'knowledge', shape: 'prompt-text' },
      to: { mediaType: 'audio/wav' },
    });
    expect(path?.steps).toHaveLength(1);
    expect(path?.projectedUnits).toBe(0);
    expect(path?.steps[0]?.address.endpoints.openai).toBe('http://127.0.0.1:8000/v1');
  });
});
