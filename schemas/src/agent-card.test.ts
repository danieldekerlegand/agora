import { describe, expect, it } from 'vitest';

import {
  isKcbManifestExtensionUri,
  KCB_LEGACY_EXTENSION_URI_REMOVED_IN,
  KCB_MANIFEST_EXTENSION_URI,
  KCB_MANIFEST_EXTENSION_URI_LEGACY,
  SPEC_VERSIONS,
  type AgentCard,
  type AgentExtension,
} from './index.ts';

describe('AgentCard surface', () => {
  it('exports the ratified KCB manifest extension URI (capability-bus.md §2, §2.3)', () => {
    expect(KCB_MANIFEST_EXTENSION_URI).toBe('https://w3id.org/koine/kcb/manifest/0.3');
  });

  it('models a card whose KCB payload rides under capabilities.extensions[].params', () => {
    const extension: AgentExtension = {
      uri: KCB_MANIFEST_EXTENSION_URI,
      description: 'Koine capability-bus manifest',
      required: false,
      params: { kcb_version: '0.3.0' },
    };
    const card: AgentCard = {
      name: 'orchestrator:agent:composer',
      url: 'https://composer.example/a2a',
      capabilities: { extensions: [extension] },
    };
    expect(card.capabilities?.extensions?.[0]?.uri).toBe(KCB_MANIFEST_EXTENSION_URI);
    expect(card.capabilities?.extensions?.[0]?.params?.kcb_version).toBe('0.3.0');
  });
});

describe("KCB §2.3's dual-accept window", () => {
  it('names both namespace roots — the current one emitted, the legacy one only accepted', () => {
    expect(KCB_MANIFEST_EXTENSION_URI).toBe('https://w3id.org/koine/kcb/manifest/0.3');
    expect(KCB_MANIFEST_EXTENSION_URI_LEGACY).toBe('https://koine.dev/kcb/manifest/0.3');
  });

  it('moved only the namespace ROOT — same path, same version segment (§2.3 "What moved")', () => {
    // The two URIs name the same manifest-payload family and the same `0.3` shape, which is why
    // a consumer may read `params` identically from either. If a future move changed the path or
    // the version segment as well, that would be a different payload and this would be wrong.
    const path = (uri: string): string => new URL(uri).pathname.replace(/^\/koine/, '');
    expect(path(KCB_MANIFEST_EXTENSION_URI)).toBe('/kcb/manifest/0.3');
    expect(path(KCB_MANIFEST_EXTENSION_URI_LEGACY)).toBe('/kcb/manifest/0.3');
  });

  it('matches either root as identifying the same extension (§2.3a)', () => {
    expect(isKcbManifestExtensionUri(KCB_MANIFEST_EXTENSION_URI)).toBe(true);
    expect(isKcbManifestExtensionUri(KCB_MANIFEST_EXTENSION_URI_LEGACY)).toBe(true);
    // Somebody else's extension, a near-miss root, and a non-string are all not it.
    expect(isKcbManifestExtensionUri('https://example.com/other/1')).toBe(false);
    expect(isKcbManifestExtensionUri('https://w3id.org/koine/kcb/manifest/0.4')).toBe(false);
    expect(isKcbManifestExtensionUri(undefined)).toBe(false);
    expect(isKcbManifestExtensionUri(null)).toBe(false);
  });

  it('EXPIRES the tolerance: this test goes red the moment agora pins KCB 0.6.0 (§2.3e)', () => {
    // A transition window with no end condition in code is how a transition window becomes
    // forever. §2.3e ends the obligation at KCB 0.6.0 — past it a producer MUST NOT emit the
    // legacy URI and a consumer is no longer obliged to accept it. When `SPEC_VERSIONS.kcb`
    // reaches that minor this assertion fails, and the fix is to DELETE the legacy constant,
    // `isKcbManifestExtensionUri`, and every acceptance keyed off them — not to move the bar.
    // (§7.3e permits moving the removal version LATER, never earlier; that is a koine edit
    // this constant would then follow.)
    expect(KCB_LEGACY_EXTENSION_URI_REMOVED_IN).toBe('0.6.0');
    const minor = (version: string): number => Number(version.split('.')[1]);
    const pinned = SPEC_VERSIONS.kcb.split('.');
    expect(pinned[0]).toBe(KCB_LEGACY_EXTENSION_URI_REMOVED_IN.split('.')[0]);
    expect(minor(SPEC_VERSIONS.kcb)).toBeLessThan(minor(KCB_LEGACY_EXTENSION_URI_REMOVED_IN));
  });
});
