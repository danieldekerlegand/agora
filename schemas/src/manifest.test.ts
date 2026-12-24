import { describe, expect, it } from 'vitest';

import {
  embedManifest,
  isCapabilityManifest,
  isCompatibleKcbVersion,
  KCB_READABLE_MINORS,
  KCB_MANIFEST_EXTENSION_URI,
  KCB_MANIFEST_EXTENSION_URI_LEGACY,
  ManifestError,
  parseManifest,
  parseManifestBody,
  SPEC_VERSIONS,
  toAgentCardExtension,
  type AgentCard,
  type CapabilityManifest,
} from './index.ts';

/** The KCB manifest body — the payload that rides under `capabilities.extensions[].params` (§2). */
function manifestBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    kcb_version: SPEC_VERSIONS.kcb,
    identity: 'orchestrator:agent:composer',
    endpoints: { a2a: 'https://composer.example/.well-known/agent-card.json' },
    consumes: [{ plane: 'knowledge', shape: 'mood-descriptor' }],
    produces: [{ plane: 'media', media_types: ['audio/midi'], world_pattern: '*' }],
    capabilities: [
      {
        name: 'compose',
        inputs: [{ plane: 'knowledge', shape: 'mood-descriptor' }],
        outputs: [{ plane: 'media', media_types: ['audio/midi'] }],
        cost: { tier: 'paid', est_units: 1200 },
      },
    ],
    ...overrides,
  };
}

/**
 * The A2A AgentCard a provider serves at `/.well-known/agent-card.json` (§2): the KCB
 * {@link manifestBody} rides as the single {@link KCB_MANIFEST_EXTENSION_URI} extension.
 */
function manifest(
  bodyOverrides: Record<string, unknown> = {},
  cardOverrides: Record<string, unknown> = {},
): AgentCard {
  return {
    name: 'orchestrator:agent:composer',
    url: 'https://composer.example/a2a',
    capabilities: {
      extensions: [
        {
          uri: KCB_MANIFEST_EXTENSION_URI,
          description: 'Koine capability-bus manifest',
          required: false,
          params: manifestBody(bodyOverrides),
        },
      ],
    },
    ...cardOverrides,
  };
}

describe('parseManifest', () => {
  it('reads the KCB §2 example out of the card extension', () => {
    const parsed: CapabilityManifest = parseManifest(manifest());
    expect(parsed.identity).toBe('orchestrator:agent:composer');
    expect(parsed.capabilities?.[0]?.cost?.est_units).toBe(1200);
  });

  it('keeps what it does not read — unknown fields on the params and on the card both survive (§3)', () => {
    // The provider's manifest is authoritative (KCB §3): the index is a cache of it, not a
    // reduction of it.
    const card = manifest(
      { signing: { key_id: 'k1', alg: 'ed25519' }, futureField: [1, 2] },
      { experimentalCardField: 'keep-me' },
    );
    const parsed = parseManifest(card);
    expect(parsed).toMatchObject(card.capabilities?.extensions?.[0]?.params ?? {});
    expect((parsed as unknown as Record<string, unknown>).futureField).toEqual([1, 2]);
    expect((card as Record<string, unknown>).experimentalCardField).toBe('keep-me');
  });

  it('requires a KINP identity — a provider is a fabric entity (§2)', () => {
    expect(() => parseManifest(manifest({ identity: 'composer' }))).toThrow(ManifestError);
    expect(() => parseManifest(manifest({ identity: 'composer' }))).toThrow(/manifest.identity/);
  });

  it('keeps a port on a plane it does not know, as §7.2 requires', () => {
    const haptic = { plane: 'haptic', channels: 2 };
    expect(parseManifest(manifest({ produces: [haptic] })).produces).toEqual([haptic]);
  });

  it('rejects a port that names no plane at all', () => {
    expect(() => parseManifest(manifest({ produces: [{}] }))).toThrow(
      /manifest.produces\[0\].plane/,
    );
  });

  it('rejects a media port with no media types', () => {
    const bad = manifest({ produces: [{ plane: 'media' }] });
    expect(() => parseManifest(bad)).toThrow(/media_types/);
  });

  it('rejects a cost whose est_units is not a finite number', () => {
    const bad = manifest({
      capabilities: [{ name: 'compose', cost: { est_units: 'lots' } }],
    });
    expect(() => parseManifest(bad)).toThrow(/capabilities\[0\].cost.est_units/);
  });

  it('rejects junk outright', () => {
    expect(() => parseManifest(null)).toThrow(ManifestError);
    expect(() => parseManifest([])).toThrow(ManifestError);
    expect(() => parseManifest({})).toThrow(/KCB manifest extension/);
  });

  it('reads a provider that serves both §4 transports plus its own named addresses', () => {
    // The provider-router's shape: `mcp` and `a2a` (the spec's named transports) alongside
    // addresses KCB names nowhere. The map is open on purpose — a provider publishes what it
    // serves — so every one of these must survive the narrowing as a string, and the
    // transports must not need special-casing to get through.
    const endpoints = {
      openai: 'https://router.example/v1',
      mcp: 'https://router.example/mcp',
      a2a: 'https://router.example/a2a',
      doctor: 'https://router.example/doctor',
      manifest: 'https://router.example/.well-known/agent-card.json',
    };
    const parsed = parseManifest(manifest({ endpoints }));
    expect(parsed.endpoints).toEqual(endpoints);
  });

  it('carries a capability’s §4.3a effect class through untouched', () => {
    // The operand a declared autonomy posture reads (KCB 0.4.8 §4.3a). It is optional, it sits
    // outside the port's `schema_id` digest exactly as `cost` does, and the narrower's job is to
    // hand it to the reader verbatim — a consumer that gates on class must see what the provider
    // declared, not what this package thought of it.
    const effect = { reversibility: 'irreversible', visibility: 'external', note: 'publishes' };
    const parsed = parseManifest(
      manifest({ capabilities: [{ name: 'publish', effect }] }),
    );
    expect(parsed.capabilities?.[0]?.effect).toEqual(effect);
  });

  it('leaves an absent effect class absent — §4.3a reads it as unknown, not harmless', () => {
    // The narrower must not supply one. A default that read as benign would convert a missing
    // declaration into a silent grant of permanence, which is the exact direction §4.3a inverts.
    const parsed = parseManifest(manifest({ capabilities: [{ name: 'compose' }] }));
    expect(parsed.capabilities?.[0]?.effect).toBeUndefined();
  });

  it('rejects a transport endpoint that is not an address', () => {
    // A dialable address or nothing: a non-string `mcp` would reach a peer as a dead promise
    // (ADR-0001 decision 3), so it is refused at the index rather than handed out.
    expect(() => parseManifest(manifest({ endpoints: { mcp: null } }))).toThrow(
      /manifest.endpoints.mcp/,
    );
  });
});

describe('the KCB extension on the card', () => {
  it('throws, naming the path, when the card carries no KCB manifest extension', () => {
    const noExtensions = manifest({}, { capabilities: {} });
    expect(() => parseManifest(noExtensions)).toThrow(ManifestError);
    expect(() => parseManifest(noExtensions)).toThrow(/capabilities.extensions/);
    // A card whose only extension is somebody else's advertises no KCB ports (§3).
    const otherOnly = manifest(
      {},
      { capabilities: { extensions: [{ uri: 'https://example.com/other/1' }] } },
    );
    expect(() => parseManifest(otherOnly)).toThrow(/found none/);
  });

  it('throws when the card carries more than one KCB manifest extension', () => {
    const twice = manifest(
      {},
      {
        capabilities: {
          extensions: [
            { uri: KCB_MANIFEST_EXTENSION_URI, params: manifestBody() },
            { uri: KCB_MANIFEST_EXTENSION_URI, params: manifestBody() },
          ],
        },
      },
    );
    expect(() => parseManifest(twice)).toThrow(ManifestError);
    expect(() => parseManifest(twice)).toThrow(/expected exactly one/);
  });

  it('names the offending path inside the params when they fail validation', () => {
    const bad = manifest({ endpoints: { a2a: 42 } });
    expect(() => parseManifest(bad)).toThrow(/manifest.endpoints.a2a/);
  });
});

describe('parseManifestBody vs parseManifest', () => {
  it('validates a bare params body, while parseManifest wants the whole card', () => {
    const body = manifestBody();
    expect(parseManifestBody(body).identity).toBe('orchestrator:agent:composer');
    // The bare body is not itself an AgentCard — its `capabilities` is the invocable-unit
    // array, not `{ extensions }` — so parseManifest rejects it.
    expect(() => parseManifest(body)).toThrow(/KCB manifest extension/);
    // And the card is not a bare body: it has no top-level kcb_version.
    expect(() => parseManifestBody(manifest())).toThrow(/kcb_version/);
  });

  it('isCapabilityManifest guards a full card, not a bare body', () => {
    expect(isCapabilityManifest(manifest())).toBe(true);
    expect(isCapabilityManifest(manifestBody())).toBe(false);
    expect(isCapabilityManifest({})).toBe(false);
  });
});

describe('the pre-11 shape migration is a hard break', () => {
  it('rejects a bare pre-11 KCB manifest object (no capabilities.extensions)', () => {
    // Before koine:11 the manifest WAS the served document: a bare KCB object with
    // kcb_version + identity + endpoints at the top level. Post-11 it rides under
    // `capabilities.extensions[].params`. Feeding the old shape to parseManifest must FAIL
    // loudly — otherwise a stale pre-11 manifest would be silently mis-parsed as a card.
    const preEleven = manifestBody();
    expect((preEleven as Record<string, unknown>).capabilities).not.toHaveProperty('extensions');
    expect(() => parseManifest(preEleven)).toThrow(ManifestError);
    expect(() => parseManifest(preEleven)).toThrow(/KCB manifest extension/);
    // The bare body only parses through the explicit pre-11-body path.
    expect(parseManifestBody(preEleven).identity).toBe('orchestrator:agent:composer');
  });
});

describe('emitting the KCB extension', () => {
  it('wraps a manifest as the single KCB extension, uri + required per §2', () => {
    const body = parseManifestBody(manifestBody());
    const extension = toAgentCardExtension(body);
    expect(extension.uri).toBe(KCB_MANIFEST_EXTENSION_URI);
    expect(extension.required).toBe(false);
    expect(extension.params).toBe(body);
  });

  it('advertises no endpoint the source manifest does not carry', () => {
    const body = parseManifestBody(manifestBody());
    const extension = toAgentCardExtension(body);
    // The params are the manifest body verbatim — the emitter invents no endpoints of its own.
    expect(extension.params?.endpoints).toBe(body.endpoints);
    expect(Object.keys(extension.params?.endpoints as object)).toEqual(['a2a']);
  });

  it('emit ∘ parse is the identity on the KCB §2 example (round-trips through a card)', () => {
    const body = parseManifestBody(manifestBody());
    const card = embedManifest({ name: body.identity, url: 'https://composer.example/a2a' }, body);
    const parsed = parseManifest(card);
    expect(parsed).toEqual(body);
  });

  it('embedManifest replaces an existing KCB extension and preserves the rest of the card', () => {
    const first = parseManifestBody(manifestBody());
    const second = parseManifestBody(manifestBody({ version: '2' }));
    const card = embedManifest(
      {
        name: 'orchestrator:agent:composer',
        capabilities: { extensions: [{ uri: 'https://example.com/other/1' }] },
        experimentalCardField: 'keep-me',
      },
      first,
    );
    const replaced = embedManifest(card, second);
    // Exactly one KCB extension survives (parseManifest would throw on two), now the second body.
    expect(parseManifest(replaced).version).toBe('2');
    const kcb = replaced.capabilities?.extensions?.filter(
      (e) => e.uri === KCB_MANIFEST_EXTENSION_URI,
    );
    expect(kcb).toHaveLength(1);
    // Someone else's extension and unmodeled card fields are left alone.
    expect(replaced.capabilities?.extensions?.some((e) => e.uri === 'https://example.com/other/1')).toBe(
      true,
    );
    expect((replaced as Record<string, unknown>).experimentalCardField).toBe('keep-me');
  });
});

describe('isCompatibleKcbVersion', () => {
  it.each([SPEC_VERSIONS.kcb, '0.3.0', '0.4.7', '0.5.0', '0.5.9', '0.5.12'])('reads %s', (version) => {
    expect(isCompatibleKcbVersion(version)).toBe(true);
    expect(parseManifest(manifest({ kcb_version: version })).kcb_version).toBe(version);
  });

  it.each(['1.0.0', '1.4.0', '0.2.0', '0.6.0', '0.50.0', '0.5.x', 'v0.5.0', ''])(
    'refuses %j',
    (version) => {
      expect(isCompatibleKcbVersion(version)).toBe(false);
    },
  );

  it('can read whatever this build itself emits, and says what it reads when it refuses', () => {
    expect(isCompatibleKcbVersion(SPEC_VERSIONS.kcb)).toBe(true);
    const { oldest, newest } = KCB_READABLE_MINORS;
    expect(() => parseManifest(manifest({ kcb_version: '0.6.0' }))).toThrow(
      `manifest.kcb_version 0.6.0 is not readable by this build, which reads KCB ${oldest} through ${newest}`,
    );
  });
});

/**
 * The card koine prints in KCB §2, with its `…` placeholders filled in. It carries no `identity`
 * and no `endpoints` in `params`, which is what a participant writing to the spec publishes.
 */
function koineExample(): AgentCard {
  return {
    name: 'orchestrator:agent:composer',
    supported_interfaces: [
      { url: 'https://composer.example/grpc', protocol_binding: 'GRPC' },
      { url: 'https://composer.example/a2a', protocol_binding: 'JSONRPC' },
    ],
    capabilities: {
      extensions: [
        {
          uri: KCB_MANIFEST_EXTENSION_URI,
          description: 'Koine capability-bus manifest',
          required: false,
          params: {
            kcb_version: '0.5.9',
            mcp: 'https://composer.example/mcp',
            produces: [
              {
                plane: 'media',
                media_types: ['audio/wav'],
                world_pattern: '*',
                schema_id: 'sha256-aa',
                volume: { unit: 'event', rate: { typical: 2, peak: 30 } },
              },
            ],
            consumes: [
              { plane: 'knowledge', dialect: 'grounding-only', schema_id: 'sha256-bb' },
              { plane: 'entity', types: ['mood', 'scene'], schema_id: 'sha256-cc' },
            ],
            capabilities: [
              {
                name: 'compose',
                version: '1.2.0',
                binding: { tool: 'compose' },
                inputs: [
                  {
                    plane: 'knowledge',
                    shape: 'mood-descriptor',
                    payload_schema_id: 'sha256-dd',
                    schema_id: 'sha256/kcb2-ee',
                  },
                ],
                outputs: [{ plane: 'media', media_types: ['audio/midi'], schema_id: 'sha256-ff' }],
                cost: { tier: 'paid', est_units: 1200 },
                deprecated: true,
                removal_version: '3.0.0',
              },
              { name: 'compose', version: '2.0.0', binding: { tool: 'compose_2' } },
            ],
            auth: {
              scheme: 'capability-token',
              grants_required: ['invoke:compose'],
              accepted_issuers: ['orchestrator:agent:governance'],
            },
            signing: { key_id: 'k1', alg: 'ed25519' },
          },
        },
      ],
    },
  };
}

describe('a card written to KCB §2', () => {
  it('reads identity and addresses off the card, and keeps the rest as published', () => {
    const card = koineExample();
    const before = JSON.stringify(card);
    const parsed = parseManifest(card);
    expect(parsed).toEqual({
      ...card.capabilities?.extensions?.[0]?.params,
      identity: 'orchestrator:agent:composer',
      endpoints: { a2a: 'https://composer.example/a2a', mcp: 'https://composer.example/mcp' },
    });
    expect(parsed.capabilities?.map((c) => [c.version, c.deprecated, c.binding?.tool])).toEqual([
      ['1.2.0', true, 'compose'],
      ['2.0.0', undefined, 'compose_2'],
    ]);
    expect(JSON.stringify(card)).toBe(before);
  });

  it('reads the interface list in A2A’s camelCase JSON, and the v0.x url without one', () => {
    const bare = koineExample();
    delete bare.supported_interfaces;
    const url = 'https://composer.example/a2a';
    const supportedInterfaces = [{ url, protocolBinding: 'JSONRPC' }];
    expect(parseManifest({ ...bare, supportedInterfaces }).endpoints.a2a).toBe(url);
    expect(parseManifest({ ...bare, url }).endpoints.a2a).toBe(url);
  });

  it('gives no A2A address for a binding agora cannot dial', () => {
    const grpc = [{ url: 'https://composer.example/grpc', protocol_binding: 'GRPC' }];
    expect(parseManifest({ ...koineExample(), supported_interfaces: grpc }).endpoints).toEqual({
      mcp: 'https://composer.example/mcp',
    });
  });

  it('fills in what `endpoints` does not state, and lets it win where it does', () => {
    const mixed = (endpoints: Record<string, string>) => {
      const card = koineExample();
      Object.assign(card.capabilities?.extensions?.[0]?.params ?? {}, { endpoints });
      return parseManifest(card).endpoints;
    };
    expect(mixed({ a2a: 'http://old/a2a' })).toEqual({
      a2a: 'http://old/a2a',
      mcp: 'https://composer.example/mcp',
    });
    expect(mixed({})).toEqual(parseManifest(koineExample()).endpoints);
  });

  it('skips a JSON-RPC interface with no address, and a v0.x url for another transport', () => {
    const bare = koineExample();
    delete bare.supported_interfaces;
    const url = 'https://composer.example/a2a';
    const supported_interfaces = [
      { protocol_binding: 'JSONRPC' },
      { url: '', protocol_binding: 'JSONRPC' },
      { url, protocol_binding: 'JSONRPC' },
    ];
    expect(parseManifest({ ...bare, supported_interfaces }).endpoints.a2a).toBe(url);
    expect(parseManifest({ ...bare, url, preferredTransport: 'GRPC' }).endpoints.a2a).toBe(
      undefined,
    );
  });

  it('falls back to the v0.x url when the interface list is empty', () => {
    const url = 'https://composer.example/a2a';
    const card = { ...koineExample(), supported_interfaces: [], url };
    expect(parseManifest(card).endpoints.a2a).toBe(url);
  });

  it('refuses a malformed `mcp` by the name the author wrote', () => {
    const card = koineExample();
    Object.assign(card.capabilities?.extensions?.[0]?.params ?? {}, { mcp: 7 });
    expect(() => parseManifest(card)).toThrow('manifest.mcp must be');
  });

  it('refuses a card and a manifest that name different providers', () => {
    const card = manifest({}, { name: 'someone:agent:else' });
    expect(() => parseManifest(card)).toThrow(/name different providers/);
    // A display name is not an identity, so it disagrees with nothing.
    expect(parseManifest(manifest({}, { name: 'Composer' })).identity).toBe(
      'orchestrator:agent:composer',
    );
  });

  it('still reads a card whose version is not semver, as it did before 0.5', () => {
    const card = manifest({ capabilities: [{ name: 'compose', version: 'v1' }] });
    expect(parseManifest(card).capabilities?.[0]?.version).toBe('v1');
  });

  it('refuses a card with no KINP identity anywhere', () => {
    expect(() => parseManifest({ ...koineExample(), name: 'Composer' })).toThrow(
      /manifest.identity/,
    );
  });

  it.each([
    [{ version: 2 }, 'version'],
    [{ removal_version: 3 }, 'removal_version'],
    [{ deprecated: 'false' }, 'deprecated'],
    [{ endpoint: 5 }, 'endpoint'],
    [{ cost: { est_units: 1, unpriced: 'x' } }, 'cost.unpriced'],
    [{ binding: 'compose_2' }, 'binding'],
    [{ binding: { tool: 7 } }, 'binding.tool'],
    [{ binding: { endpoint: '' } }, 'binding.endpoint'],
    [{ inputs: [{ plane: 'knowledge', schema_id: 1 }] }, 'inputs[0].schema_id'],
    [{ inputs: [{ plane: 'knowledge', payload_schema_id: '' }] }, 'inputs[0].payload_schema_id'],
    [{ inputs: [{ plane: 'knowledge', shape: 1 }] }, 'inputs[0].shape'],
    [{ inputs: [{ plane: 'knowledge', dialect: null }] }, 'inputs[0].dialect'],
    [{ inputs: [{ plane: 'knowledge', worlds: 'earth' }] }, 'inputs[0].worlds'],
    [{ inputs: [{ plane: 'media', media_types: [], shape: 1 }] }, 'inputs[0].shape'],
    [{ inputs: [{ plane: 'media', media_types: [], world_pattern: 1 }] }, 'inputs[0].world_pattern'],
  ])('refuses the malformed entry %j, naming the path', (fields, path) => {
    const bad = manifest({ capabilities: [{ name: 'compose', ...fields }] });
    expect(() => parseManifest(bad)).toThrow(`manifest.capabilities[0].${path} must be`);
  });
});

describe("reading a card through KCB §2.3's dual-accept window", () => {
  /** The same card, with its KCB extension entry re-rooted onto whichever URI is given. */
  function cardWithUri(uri: string): AgentCard {
    return manifest({}, {
      capabilities: {
        extensions: [
          { uri, description: 'Koine capability-bus manifest', required: false, params: manifestBody() },
        ],
      },
    });
  }

  it('reads the SAME manifest off a legacy-rooted card and a current-rooted one (§2.3a)', () => {
    // The clause this covers: a consumer that matches only one of the two roots is
    // non-conformant for the duration of the window. A peer that has not migrated yet is still
    // discoverable, and its `params` are read identically.
    const current = parseManifest(cardWithUri(KCB_MANIFEST_EXTENSION_URI));
    const legacy = parseManifest(cardWithUri(KCB_MANIFEST_EXTENSION_URI_LEGACY));
    expect(legacy.identity).toBe('orchestrator:agent:composer');
    expect(legacy).toEqual(current);
    expect(isCapabilityManifest(cardWithUri(KCB_MANIFEST_EXTENSION_URI_LEGACY))).toBe(true);
  });

  it('does not count a legacy mirror as a second manifest, and the current root wins (§2.3c)', () => {
    // A producer MAY additionally serve the legacy entry so that a pre-window consumer finds it.
    // Both orderings, because a card lists its extensions in whatever order it likes and the
    // authoritative entry is chosen by ROOT, never by position.
    const mirrored = (order: 'current-first' | 'legacy-first'): AgentCard => {
      const currentEntry = { uri: KCB_MANIFEST_EXTENSION_URI, params: manifestBody() };
      const legacyEntry = {
        uri: KCB_MANIFEST_EXTENSION_URI_LEGACY,
        params: manifestBody({ identity: 'orchestrator:agent:stale' }),
      };
      return manifest({}, {
        capabilities: {
          extensions: order === 'current-first' ? [currentEntry, legacyEntry] : [legacyEntry, currentEntry],
        },
      });
    };
    expect(parseManifest(mirrored('current-first')).identity).toBe('orchestrator:agent:composer');
    expect(parseManifest(mirrored('legacy-first')).identity).toBe('orchestrator:agent:composer');
  });

  it('still rejects two entries under the SAME root — the duplicate rule is unweakened', () => {
    const twiceLegacy = manifest({}, {
      capabilities: {
        extensions: [
          { uri: KCB_MANIFEST_EXTENSION_URI_LEGACY, params: manifestBody() },
          { uri: KCB_MANIFEST_EXTENSION_URI_LEGACY, params: manifestBody() },
        ],
      },
    });
    expect(() => parseManifest(twiceLegacy)).toThrow(ManifestError);
    expect(() => parseManifest(twiceLegacy)).toThrow(/expected exactly one/);
  });

  it('emits the current root only — the producer never publishes a legacy entry (§2.3b)', () => {
    const body = parseManifestBody(manifestBody());
    expect(toAgentCardExtension(body).uri).toBe(KCB_MANIFEST_EXTENSION_URI);
  });

  it('embedManifest MIGRATES a legacy card rather than leaving a stale mirror beside it', () => {
    const legacyCard = cardWithUri(KCB_MANIFEST_EXTENSION_URI_LEGACY);
    const moved = parseManifestBody(manifestBody({ version: '2' }));
    const migrated = embedManifest(legacyCard, moved);
    const uris = migrated.capabilities?.extensions?.map((e) => e.uri);
    expect(uris).toEqual([KCB_MANIFEST_EXTENSION_URI]);
    expect(parseManifest(migrated).version).toBe('2');
  });
});
