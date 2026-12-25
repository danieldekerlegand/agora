/**
 * Verification — the half of the issuer that runs at the *relying party*, not at the issuer.
 *
 * This file exists because the alternative is worse. Every service that enforces a grant has to
 * answer the same four questions about it — is this a grant at all, was it signed by a key this
 * issuer published, does the signature cover these bytes, and is it still inside its lifetime —
 * and each service answering them for itself is four chances to answer one of them differently.
 * A verifier that reads expiry with `<=` where another reads `<` disagrees about exactly one
 * millisecond per grant, forever, and nobody finds out.
 *
 * So the check is one small function over one input a relying party already has: the JSON that
 * `GET /keys` served. {@link createGrantVerifier} takes that key set (or a getter, for a poller
 * that refreshes it) and hands back a `(presented) => IssuedGrant`. Nothing dials the issuer,
 * because a per-request round trip to the issuer is what asymmetric signing exists to avoid,
 * and because an issuer that must be reachable to authorize anything is a hub — which
 * ADR-0001 decision 3 rules out for the registry and which is no better here.
 *
 * **Refusals are graded the way `apr_grant:parse/1` grades them** — `403` you are not
 * authorized, `422` you sent something unreadable — so the refusal is one a caller can act on
 * rather than a generic failure:
 *
 * | Refusal | Status | Because |
 * |---|---|---|
 * | not a grant, unknown verb, malformed ceiling, no signature | `422` | the caller can fix the request |
 * | signed by a key that is not published, or one whose overlap ended | `403` | nothing to trust it against |
 * | signature does not cover these bytes | `403` | the claims were edited after issuance |
 * | past `expires_at` | `403` | it was a grant, and its lifetime ran out |
 *
 * An expiry is a refusal and not an error on purpose: "your grant expired at T, get another" is
 * a sentence the caller can act on, and a 500 is not.
 */
import { createHash, verify, type KeyObject } from 'node:crypto';

import {
  GrantError,
  parseGrant,
  type GrantSignature,
  type IssuedGrant,
} from './grant.ts';
import { instant, isoAt, publicKeyFrom, type Clock, type PublishedKey } from './keys.ts';

/**
 * The bytes a signature covers: every claim of the grant plus the `{key_id, alg}` naming the key
 * itself, canonically serialized (keys sorted, absent claims absent). Signing over the key
 * identity too means a grant cannot be replayed under a substituted algorithm or key id, and
 * signing over `expires_at` means a lifetime cannot be extended by editing it.
 */
export function canonicalGrantBytes(grant: {
  readonly verb: string;
  readonly scope: string;
  readonly budget_units?: number | undefined;
  readonly budget_unit?: string | undefined;
  readonly issuer?: string | undefined;
  readonly grantee: string;
  readonly expires_at: string;
  readonly derived_from?: string | undefined;
  readonly signature: { readonly key_id: string; readonly alg: string };
}): Buffer {
  return Buffer.from(
    canonicalJson({
      alg: grant.signature.alg,
      budget_unit: grant.budget_unit,
      budget_units: grant.budget_units,
      derived_from: grant.derived_from,
      expires_at: grant.expires_at,
      grantee: grant.grantee,
      // Inside the signature, not beside it (§5, MA-6). An issuer name a holder could edit
      // would let a grant be re-attributed to whichever issuer a given provider happens to
      // accept, which is the accepted-issuer check answering its own question.
      issuer: grant.issuer,
      key_id: grant.signature.key_id,
      scope: grant.scope,
      verb: grant.verb,
    }),
    'utf8',
  );
}

/**
 * A grant's fingerprint: `sha256` over the bytes its signature covers, base64url.
 *
 * What a derived grant names its parent by (`derived_from`). It identifies the parent to anyone
 * holding it — an auditor reconciling a chain, an operator reading two logs — while telling
 * somebody who does not hold it nothing they could spend.
 */
export function grantFingerprint(grant: IssuedGrant): string {
  return createHash('sha256').update(canonicalGrantBytes(grant)).digest('base64url');
}

/** Whether `grant`'s signature verifies under `key`. Shape errors are `false`, not throws — a
 * verifier is asked a question, and "this is not a grant I can verify" is an answer to it. */
export function verifyGrantSignature(grant: IssuedGrant, key: KeyObject): boolean {
  try {
    return verify(null, canonicalGrantBytes(grant), key, Buffer.from(grant.signature.value, 'base64url'));
  } catch {
    return false;
  }
}

/**
 * Read a presented grant back into {@link IssuedGrant} — the §5 claims via `parseGrant`, plus
 * the ones an issued grant carries: grantee, expiry, an optional parent fingerprint, and the
 * signature. Every refusal here is a `422`: the caller sent something that is not a grant, which
 * is a different failure from holding one that does not authorize.
 */
export function parseIssuedGrant(input: unknown): IssuedGrant {
  const grant = parseGrant(input);
  if (typeof input !== 'object' || input === null) {
    // Unreachable via parseGrant (a token string carries no signature), but a token string is
    // a grant *reference*, not an issued grant — say so rather than crash on the fields.
    throw new GrantError(422, 'an issued grant is an object carrying a grantee, expires_at and signature');
  }
  const record = input as Record<string, unknown>;
  const grantee = record.grantee;
  if (typeof grantee !== 'string' || grantee.trim() === '') {
    throw new GrantError(422, 'an issued grant names the "grantee" principal it was minted for');
  }
  const expires_at = record.expires_at;
  if (typeof expires_at !== 'string') {
    throw new GrantError(422, 'an issued grant carries an ISO-8601 "expires_at"');
  }
  // §5 fixes the form (KGP §3.2: UTC, `Z`, milliseconds), so every provider reads the same end.
  if (isoAt(instant(expires_at)) !== expires_at) {
    throw new GrantError(422, 'an issued grant\'s "expires_at" is a UTC instant like "2026-07-17T12:00:00.000Z"');
  }
  const derived_from = record.derived_from;
  if (derived_from !== undefined && (typeof derived_from !== 'string' || derived_from === '')) {
    throw new GrantError(422, 'an issued grant\'s "derived_from" is a fingerprint of its parent');
  }
  // §5 (MA-6): a grant names its issuing host. Read leniently and graded 422 when malformed —
  // an issuer that is the empty string is an unreadable grant, while an ABSENT one is a
  // readable grant from before 0.4.9, which `createGrantVerifier` refuses on its own terms
  // rather than here. Parsing and authorizing are different questions and stay so.
  const issuer = record.issuer;
  if (issuer !== undefined && (typeof issuer !== 'string' || issuer.trim() === '')) {
    throw new GrantError(422, 'an issued grant\'s "issuer" is the KINP id of the issuing host');
  }
  const budget_unit = record.budget_unit;
  if (budget_unit !== undefined && (typeof budget_unit !== 'string' || budget_unit === '')) {
    throw new GrantError(422, 'an issued grant\'s "budget_unit" names the unit its ceiling is in');
  }
  return {
    ...grant,
    ...(issuer === undefined ? {} : { issuer: issuer as string }),
    ...(budget_unit === undefined ? {} : { budget_unit: budget_unit as string }),
    grantee,
    expires_at,
    ...(derived_from === undefined ? {} : { derived_from }),
    signature: parseGrantSignature(record.signature),
  } as IssuedGrant;
}

function parseGrantSignature(input: unknown): GrantSignature {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new GrantError(422, 'an issued grant carries a {key_id, alg, value} signature');
  }
  const record = input as Record<string, unknown>;
  const { key_id, alg, value } = record;
  for (const [name, field] of Object.entries({ key_id, alg, value })) {
    if (typeof field !== 'string' || field === '') {
      throw new GrantError(422, `a grant signature's "${name}" must be a non-empty string`);
    }
  }
  return { key_id: key_id as string, alg: alg as string, value: value as string };
}

/**
 * Whether a grant reaches this provider from **another** authority domain (KCB §5, MA-6).
 *
 * By KINP namespace (§3.4), which is what names a minting authority — the same operand §3.1(c)
 * attributes a federated `find` entry by. A grant that names no issuer is not treated as
 * crossing: the accepted-issuer check above is what has an opinion about a grant with no issuer,
 * and two refusals for one defect would make the message about the wrong thing.
 */
function crossesDomain(
  grant: IssuedGrant,
  domain: { readonly namespace: string; readonly budgetUnits: readonly string[] },
): boolean {
  if (grant.issuer === undefined) return false;
  const [namespace] = grant.issuer.split(':');
  return namespace !== undefined && namespace !== domain.namespace;
}

/** Whether `grant` has aged out at `at`. The instant `expires_at` names is the first one the
 * grant no longer covers, so a lifetime is half-open and two verifiers cannot disagree by a
 * millisecond over which side of it they are on. */
export function isExpired(grant: IssuedGrant, at: string): boolean {
  return instant(at) >= instant(grant.expires_at);
}

/** Where the verifying material comes from: the key set as fetched, or a getter over whatever a
 * poller most recently fetched — so a long-lived verifier follows a rotation without rebuilding. */
export type KeySource = readonly PublishedKey[] | (() => readonly PublishedKey[]);

export interface GrantVerifierOptions {
  /** Exactly what `GET /keys` served: `{key_id, alg, public_key, not_after?}` entries. */
  readonly keys: KeySource;
  readonly now?: Clock;
  /**
   * The grant issuers this relying party honours — its manifest's `auth.accepted_issuers[]`
   * (KCB §2, §5, MA-6). Omit it and no issuer check runs, which is the **single-issuer** case
   * and is already fail-closed by construction: the key set is one issuer's published keys, so
   * a grant from anybody else has no key here to verify against and is refused two checks down.
   *
   * Set it wherever a door holds more than one issuer's keys. Then the set is the whole of the
   * federation: a grant whose issuer is outside it — or which names none at all — is **not
   * authorization**, and is refused exactly as a missing grant is.
   */
  readonly acceptedIssuers?: readonly string[];
  /**
   * This relying party's own authority domain, as a KINP namespace, and the budget units it can
   * interpret (KCB §5, MA-6). Both are needed for one rule and neither is useful alone, so they
   * travel together: a grant whose issuer is in **another** domain and whose ceiling denominates
   * in a unit this provider cannot interpret is refused **for want of a unit**, never converted.
   */
  readonly domain?: { readonly namespace: string; readonly budgetUnits: readonly string[] };
}

/** Verify one presented grant, or refuse with a graded {@link GrantError}. */
export type GrantVerifier = (presented: unknown) => IssuedGrant;

/**
 * Build a verifier over a published key set. This is the seam downstream enforcement consumes:
 * poll `/keys`, hold the answer, verify locally, and grade a refusal the way the router does.
 */
export function createGrantVerifier(options: GrantVerifierOptions): GrantVerifier {
  const now = options.now ?? (() => new Date().toISOString());
  const source = options.keys;
  const keysOf = typeof source === 'function' ? source : (): readonly PublishedKey[] => source;
  const accepted = options.acceptedIssuers;
  const domain = options.domain;
  return (presented: unknown): IssuedGrant => {
    const grant = parseIssuedGrant(presented);
    const at = now();
    // §5 (MA-6), before anything else about the grant's claims: an issuer this door does not
    // accept is not authorization, whatever it says it authorizes. 403 and not 422 — the grant
    // is perfectly readable, it is just not one this provider's governance recognizes.
    if (accepted !== undefined) {
      if (grant.issuer === undefined) {
        throw new GrantError(
          403,
          'this grant names no issuing host, so it cannot be checked against the issuers this ' +
            `provider accepts (${accepted.join(', ')}) — capability-bus.md §5`,
        );
      }
      if (!accepted.includes(grant.issuer)) {
        throw new GrantError(
          403,
          `${JSON.stringify(grant.issuer)} is not an issuer this provider accepts ` +
            `(${accepted.join(', ')}) — a federation is a stated set of issuers, never an ` +
            'implicit one (capability-bus.md §5)',
        );
      }
    }
    // The unit rule, and it fires only where the grant actually crosses a boundary: inside one
    // domain `budget_units` means what the host says it means and always has.
    if (domain !== undefined && grant.budget_units !== undefined && crossesDomain(grant, domain)) {
      if (grant.budget_unit === undefined) {
        throw new GrantError(
          403,
          `this grant crosses an authority-domain boundary with a ${String(grant.budget_units)} ` +
            'ceiling and no stated unit; refused for want of one rather than read as this ' +
            "provider's own (capability-bus.md §5)",
        );
      }
      if (!domain.budgetUnits.includes(grant.budget_unit)) {
        throw new GrantError(
          403,
          `this provider cannot interpret the unit ${JSON.stringify(grant.budget_unit)} this ` +
            `grant's ceiling denominates in (it reads ${domain.budgetUnits.join(', ')}); refused ` +
            'rather than converted silently (capability-bus.md §5)',
        );
      }
    }
    const material = keysOf().find((key) => key.key_id === grant.signature.key_id);
    if (material === undefined) {
      // Either it was never minted here, or its overlap window ended and it left the key set.
      // Both are the same answer to the caller: there is nothing here to trust this against.
      throw new GrantError(
        403,
        `no published key ${JSON.stringify(grant.signature.key_id)} to verify this grant against`,
      );
    }
    if (material.not_after !== undefined && instant(at) >= instant(material.not_after)) {
      throw new GrantError(
        403,
        `key ${JSON.stringify(material.key_id)} retired at ${material.not_after}`,
      );
    }
    if (material.alg !== grant.signature.alg) {
      throw new GrantError(
        403,
        `key ${JSON.stringify(material.key_id)} signs ${material.alg}, not ${JSON.stringify(grant.signature.alg)}`,
      );
    }
    if (!verifyGrantSignature(grant, publicKeyFrom(material))) {
      throw new GrantError(403, 'the grant signature does not cover these claims');
    }
    if (isExpired(grant, at)) {
      throw new GrantError(403, `the grant expired at ${grant.expires_at}`);
    }
    return grant;
  };
}

/** Verify one grant without keeping a verifier around. {@link createGrantVerifier} is the shape
 * to reach for when the key set is polled rather than passed once. */
export function verifyGrant(presented: unknown, options: GrantVerifierOptions): IssuedGrant {
  return createGrantVerifier(options)(presented);
}

/** Deterministic JSON: object keys sorted, absent values absent. Two issuers signing the same
 * grant sign the same bytes, which is what makes a signature checkable anywhere. */
function canonicalJson(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}
