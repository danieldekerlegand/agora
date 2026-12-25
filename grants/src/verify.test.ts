/**
 * Verification, driven the way a relying party actually meets it: over grants that went through
 * JSON, against key material that came off `GET /keys`, on a clock that can be wound forward.
 */
import { describe, expect, it } from 'vitest';

import { GrantError, permits, type IssuedGrant } from './grant.ts';
import { createGrantIssuer } from './issuer.ts';
import { createSigningKey, type PublishedKey } from './keys.ts';
import { createGrantVerifier, isExpired, parseIssuedGrant, verifyGrant } from './verify.ts';

const START = '2026-08-13T12:00:00.000Z';
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const GRANTEE = 'example:agent:some-principal';

function testClock(startIso = START): { now: () => string; advance: (ms: number) => void } {
  let at = Date.parse(startIso);
  return {
    now: () => new Date(at).toISOString(),
    advance: (ms: number) => {
      at += ms;
    },
  };
}

/** Exactly what a relying party holds: the grant as it came off the wire. A value with no JSON
 * form at all (`undefined`) stays itself — "nothing was presented" is a case too. */
function overTheWire<T>(value: T): unknown {
  const json = JSON.stringify(value);
  return json === undefined ? value : (JSON.parse(json) as unknown);
}

function refusalOf(fn: () => unknown): { status: number; message: string } {
  try {
    fn();
    return { status: 0, message: 'no refusal' };
  } catch (err) {
    if (err instanceof GrantError) return { status: err.status, message: err.message };
    throw err;
  }
}

describe('a grant carries its lifetime', () => {
  it('mints an expiry the caller can read, one lifetime out', () => {
    const clock = testClock();
    const issuer = createGrantIssuer({
      key: createSigningKey('k1'),
      lifetimeMs: 2 * HOUR,
      now: clock.now,
    });
    const grant = issuer.issue({ grantee: GRANTEE, scope: 'invoke:finetune' });
    expect(grant.expires_at).toBe('2026-08-13T14:00:00.000Z');
    expect(isExpired(grant, START)).toBe(false);
    expect(isExpired(grant, grant.expires_at)).toBe(true);
  });

  it('refuses to be configured to mint one that never expires', () => {
    const key = createSigningKey('k1');
    for (const lifetimeMs of [0, -1, Number.POSITIVE_INFINITY, Number.NaN]) {
      expect(refusalOf(() => createGrantIssuer({ key, lifetimeMs })).status).toBe(422);
    }
  });

  it('refuses an expired grant with a 403 — an answer the caller can act on', () => {
    const clock = testClock();
    const issuer = createGrantIssuer({
      key: createSigningKey('k1'),
      lifetimeMs: HOUR,
      now: clock.now,
    });
    const grant = overTheWire(issuer.issue({ grantee: GRANTEE, scope: 'invoke:finetune' }));
    const verify = createGrantVerifier({ keys: issuer.publicKeys(), now: clock.now });

    clock.advance(HOUR - MINUTE);
    expect(verify(grant)).toMatchObject({ verb: 'invoke', scope: 'finetune' });

    clock.advance(MINUTE);
    const refusal = refusalOf(() => verify(grant));
    expect(refusal.status).toBe(403);
    expect(refusal.message).toContain('expired');
    // Not a 422: it WAS a grant, and it says when it stopped being one.
    expect(refusal.message).toContain('2026-08-13T13:00:00.000Z');
  });

  it('cannot have its lifetime extended by editing it — the expiry is signed', () => {
    const issuer = createGrantIssuer({ key: createSigningKey('k1'), lifetimeMs: HOUR });
    const grant = issuer.issue({ grantee: GRANTEE, scope: 'invoke:finetune' });
    const stretched = { ...grant, expires_at: '2099-01-01T00:00:00.000Z' };
    expect(refusalOf(() => issuer.verify(overTheWire(stretched))).status).toBe(403);
  });
});

describe('issue → rotate → verify → retire → refuse', () => {
  it('honors a grant signed under the previous key for the length of the overlap', () => {
    const clock = testClock();
    const first = createSigningKey('k1');
    const issuer = createGrantIssuer({ key: first, lifetimeMs: 8 * HOUR, now: clock.now });

    // Issued under k1, and in the caller's hands before anything rotates.
    const held = overTheWire(issuer.issue({ grantee: GRANTEE, scope: 'subscribe:world/*' }));
    expect(issuer.verify(held)).toMatchObject({ signature: { key_id: 'k1' } });

    // Rotate. New grants are minted under k2; the one already held still verifies.
    const retiring = issuer.rotate(createSigningKey('k2'), { overlapMs: 4 * HOUR });
    expect(retiring.key.key_id).toBe('k1');
    expect(issuer.issue({ grantee: GRANTEE, scope: 'fetch:asset' }).signature.key_id).toBe('k2');
    clock.advance(2 * HOUR);
    const stillGood = issuer.verify(held);
    expect(permits(stillGood, 'subscribe', 'world/consensus-reality')).toBe(true);

    // Retire the outgoing key early: every grant signed under it stops verifying at once. This
    // is the coarse instrument the issuer has instead of a revocation list.
    issuer.retire('k1');
    const refusal = refusalOf(() => issuer.verify(held));
    expect(refusal.status).toBe(403);
    expect(refusal.message).toContain('k1');
  });

  it('refuses a grant whose key aged out of the overlap without an operator saying so', () => {
    const clock = testClock();
    const issuer = createGrantIssuer({
      key: createSigningKey('k1'),
      lifetimeMs: 8 * HOUR,
      now: clock.now,
    });
    const held = overTheWire(issuer.issue({ grantee: GRANTEE, scope: 'invoke:compose' }));
    issuer.rotate(createSigningKey('k2'), { overlapMs: HOUR });

    clock.advance(HOUR - 1);
    expect(issuer.verify(held)).toMatchObject({ scope: 'compose' });

    clock.advance(1);
    expect(refusalOf(() => issuer.verify(held)).status).toBe(403);
    // The grant itself is still inside its own lifetime — it is the key that ran out.
    expect(refusalOf(() => issuer.verify(held)).message).not.toContain('expired at');
  });

  it('publishes a key set that says which key is on its way out and until when', () => {
    const clock = testClock();
    const issuer = createGrantIssuer({ key: createSigningKey('k1'), now: clock.now });
    issuer.rotate(createSigningKey('k2'), { overlapMs: 3 * HOUR });
    const published = overTheWire(issuer.publicKeys()) as PublishedKey[];
    expect(published.map((k) => k.key_id)).toEqual(['k2', 'k1']);
    expect(published[0]).not.toHaveProperty('not_after');
    expect(published[1]?.not_after).toBe('2026-08-13T15:00:00.000Z');
  });
});

describe('the verifier a relying party runs', () => {
  it('verifies from polled key material alone, without dialing the issuer', () => {
    const clock = testClock();
    const issuer = createGrantIssuer({ key: createSigningKey('k1'), now: clock.now });
    // The relying party's whole input: the JSON `GET /keys` served, and the presented grant.
    const polled = overTheWire(issuer.publicKeys()) as PublishedKey[];
    const grant = overTheWire(issuer.issue({ grantee: GRANTEE, scope: 'invoke:finetune' }));

    const verified = verifyGrant(grant, { keys: polled, now: clock.now });
    expect(verified.grantee).toBe(GRANTEE);
    expect(permits(verified, 'invoke', 'finetune')).toBe(true);
  });

  it('follows a rotation when the key set is re-polled, without being rebuilt', () => {
    const clock = testClock();
    const issuer = createGrantIssuer({ key: createSigningKey('k1'), now: clock.now });
    // A poller: whatever it last fetched is what the verifier sees.
    let polled = overTheWire(issuer.publicKeys()) as PublishedKey[];
    const verify = createGrantVerifier({ keys: () => polled, now: clock.now });

    issuer.rotate(createSigningKey('k2'), { overlapMs: 4 * HOUR });
    const minted = overTheWire(issuer.issue({ grantee: GRANTEE, scope: 'fetch:asset' }));
    // Not yet polled: the new key is not one this verifier has ever seen.
    expect(refusalOf(() => verify(minted)).status).toBe(403);

    polled = overTheWire(issuer.publicKeys()) as PublishedKey[];
    expect(verify(minted)).toMatchObject({ verb: 'fetch', scope: 'asset' });
  });

  it('refuses what it cannot trust with a 403, and what it cannot read with a 422', () => {
    const clock = testClock();
    const issuer = createGrantIssuer({ key: createSigningKey('k1'), now: clock.now });
    const keys = issuer.publicKeys();
    const verify = createGrantVerifier({ keys, now: clock.now });
    const grant = issuer.issue({ grantee: GRANTEE, scope: 'invoke:finetune', budget_units: 10 });

    // 403 — a real grant shape, nothing here that authorizes it.
    const untrusted: IssuedGrant[] = [
      { ...grant, budget_units: 10_000 },
      { ...grant, scope: '*' },
      { ...grant, grantee: 'example:agent:someone-else' },
      { ...grant, signature: { ...grant.signature, key_id: 'k9' } },
      { ...grant, signature: { ...grant.signature, alg: 'hs256' } },
    ];
    for (const presented of untrusted) {
      expect(refusalOf(() => verify(overTheWire(presented))).status).toBe(403);
    }

    // Presenting nothing is a 403, not a 422 — `apr_grant:parse/1` grades an absent grant as
    // "you are not authorized", because the caller did not send a broken grant, it sent none.
    expect(refusalOf(() => verify(undefined)).status).toBe(403);

    // 422 — not a grant. The caller can fix every one of these.
    const unreadable: unknown[] = [
      42,
      { ...grant, verb: 'publish' },
      { ...grant, budget_units: 'plenty' },
      { ...grant, expires_at: 'soon' },
      { ...grant, expires_at: '2099-01-01T00:00:00Z' },
      { ...grant, expires_at: '2099-01-01T01:00:00.000+01:00' },
      { ...grant, expires_at: undefined },
      { ...grant, grantee: '  ' },
      { ...grant, signature: undefined },
      { ...grant, signature: { key_id: 'k1', alg: 'ed25519' } },
      'invoke:finetune',
    ];
    for (const presented of unreadable) {
      expect(refusalOf(() => verify(overTheWire(presented))).status).toBe(422);
    }

    expect(verify(overTheWire(grant))).toMatchObject({ verb: 'invoke', scope: 'finetune' });
  });

  it('reads an issued grant back with every claim intact', () => {
    const issuer = createGrantIssuer({ key: createSigningKey('k1') });
    const grant = issuer.issue({ grantee: GRANTEE, scope: 'subscribe:world/x', budget_units: 4 });
    expect(parseIssuedGrant(overTheWire(grant))).toEqual(grant);
  });
});

/**
 * KCB 0.4.9's fold of MA-6 — the half of federation that was missing.
 *
 * §3.1 federated *discovery* at 0.4.6 and authorization stayed where it was: a peer registry
 * makes another domain's provider discoverable and directly dialable, so peering was returning
 * addresses that nobody could authorize a call to. §5's answer is a shape, not a protocol — a
 * grant names its issuing host, a provider states whose grants it honours, and everything
 * outside that stated set fails closed.
 */
describe('a grant names its issuing host, and an unrecognized issuer fails closed (§5, MA-6)', () => {
  const HOME = 'orchestrator:agent:governance';
  const PEER = 'coordinator:agent:governance';

  function issuerAt(identity: string, budgetUnit?: string) {
    const key = createSigningKey(`k-${identity}`);
    return createGrantIssuer({
      key,
      identity,
      ...(budgetUnit === undefined ? {} : { budgetUnit }),
      now: () => START,
    });
  }

  it('stamps the issuing host onto every grant it mints, including a derived one', () => {
    const issuer = issuerAt(HOME);
    const parent = issuer.issue({ grantee: GRANTEE, scope: 'invoke:finetune', budget_units: 100 });
    expect(parent.issuer).toBe(HOME);

    // A child is a grant in its own right, issued by THIS host whoever issued the parent.
    const child = issuer.derive({ parent: overTheWire(parent), scope: 'invoke:finetune', budget_units: 10 });
    expect(child.issuer).toBe(HOME);
  });

  it('refuses a grant from an issuer outside the stated set — 403, not 422', () => {
    const peer = issuerAt(PEER);
    const foreign = peer.issue({ grantee: GRANTEE, scope: 'invoke:finetune' });

    // The door holds BOTH issuers' keys, so the signature verifies. What refuses it is §5's
    // stated set and nothing else — which is the only way to test the rule rather than the
    // key set that would otherwise mask it.
    const verify = createGrantVerifier({
      keys: [...issuerAt(HOME).publicKeys(), ...peer.publicKeys()],
      acceptedIssuers: [HOME],
      now: () => START,
    });

    const refusal = refusalOf(() => verify(overTheWire(foreign)));
    expect(refusal.status).toBe(403);
    expect(refusal.message).toMatch(/never an implicit one/);
    expect(refusal.message).toContain(PEER);
  });

  it('accepts the same grant once the provider states that issuer', () => {
    // The control: the refusal above is attributable to the stated set, not to the key, the
    // scope, the clock or the signature.
    const peer = issuerAt(PEER);
    const foreign = peer.issue({ grantee: GRANTEE, scope: 'invoke:finetune' });
    const verify = createGrantVerifier({
      keys: peer.publicKeys(),
      acceptedIssuers: [HOME, PEER],
      now: () => START,
    });

    expect(verify(overTheWire(foreign)).issuer).toBe(PEER);
  });

  it('refuses a grant that names no issuer at all, rather than accepting it by default', () => {
    // A pre-0.4.9 grant, re-signed so only the missing issuer distinguishes it. An issuer that
    // cannot be checked is an issuer accepted by default, which is the implicit federation §5
    // refuses — so this is 403 and never a pass-through.
    const issuer = issuerAt(HOME);
    const grant = issuer.issue({ grantee: GRANTEE, scope: 'invoke:finetune' });
    const anonymous: Record<string, unknown> = { ...grant };
    delete anonymous.issuer;

    const verify = createGrantVerifier({
      keys: issuer.publicKeys(),
      acceptedIssuers: [HOME],
      now: () => START,
    });

    const refusal = refusalOf(() => verify(overTheWire(anonymous)));
    expect(refusal.status).toBe(403);
    expect(refusal.message).toMatch(/names no issuing host/);
  });

  it('leaves a single-issuer door behaving exactly as it did at 0.4.8', () => {
    // No `acceptedIssuers`: the key set IS the constraint, and it always was. A grant from
    // another domain has no published key here and is refused two checks down — the same
    // refusal, for the same reason, as before this fold.
    const issuer = issuerAt(HOME);
    const grant = issuer.issue({ grantee: GRANTEE, scope: 'invoke:finetune' });
    const verify = createGrantVerifier({ keys: issuer.publicKeys(), now: () => START });

    expect(verify(overTheWire(grant)).scope).toBe('finetune');
    const foreign = issuerAt(PEER).issue({ grantee: GRANTEE, scope: 'invoke:finetune' });
    expect(refusalOf(() => verify(overTheWire(foreign))).status).toBe(403);
  });
});

/**
 * KCB 0.4.9's fold of MA-6, second half — a spend ceiling denominates in a stated unit.
 */
describe('a cross-domain ceiling states its unit or the invoke is refused (§5, MA-6)', () => {
  const HOME = 'orchestrator:agent:governance';
  const PEER = 'coordinator:agent:governance';
  const DOMAIN = { namespace: 'orchestrator', budgetUnits: ['usd-micros'] };

  function verifierOver(issuers: readonly ReturnType<typeof createGrantIssuer>[]) {
    return createGrantVerifier({
      keys: issuers.flatMap((one) => [...one.publicKeys()]),
      acceptedIssuers: [HOME, PEER],
      domain: DOMAIN,
      now: () => START,
    });
  }

  function issuerAt(identity: string, budgetUnit?: string) {
    return createGrantIssuer({
      key: createSigningKey(`ku-${identity}-${budgetUnit ?? 'none'}`),
      identity,
      ...(budgetUnit === undefined ? {} : { budgetUnit }),
      now: () => START,
    });
  }

  it('refuses a foreign ceiling with no stated unit, for want of one', () => {
    const peer = issuerAt(PEER);
    const grant = peer.issue({ grantee: GRANTEE, scope: 'invoke:finetune', budget_units: 500 });

    const refusal = refusalOf(() => verifierOver([peer])(overTheWire(grant)));
    expect(refusal.status).toBe(403);
    expect(refusal.message).toMatch(/for want of one/);
  });

  it('refuses a unit it cannot interpret rather than converting silently', () => {
    const peer = issuerAt(PEER, 'coordinator-credits');
    const grant = peer.issue({ grantee: GRANTEE, scope: 'invoke:finetune', budget_units: 500 });

    const refusal = refusalOf(() => verifierOver([peer])(overTheWire(grant)));
    expect(refusal.status).toBe(403);
    expect(refusal.message).toMatch(/cannot interpret the unit/);
    expect(refusal.message).toContain('coordinator-credits');
  });

  it('admits a foreign ceiling in a unit it does read', () => {
    const peer = issuerAt(PEER, 'usd-micros');
    const grant = peer.issue({ grantee: GRANTEE, scope: 'invoke:finetune', budget_units: 500 });

    expect(verifierOver([peer])(overTheWire(grant)).budget_units).toBe(500);
  });

  it('says nothing about a ceiling that never leaves its own domain', () => {
    // Inside one domain `budget_units` means what the host says it means, and always has. This
    // is the clause NOT firing, which is what keeps 0.4.9 a patch for a single-host deployment.
    const home = issuerAt(HOME);
    const grant = home.issue({ grantee: GRANTEE, scope: 'invoke:finetune', budget_units: 500 });

    expect(verifierOver([home])(overTheWire(grant)).budget_units).toBe(500);
  });
});
