/**
 * The vendored koine schemas that wait with a held pin.
 *
 * A copy is refreshed by the change that implements it, so a row in `DECLARED_LAGS` can leave its
 * schema copy behind koine on purpose. `held-schemas.json` declares each one: the pins it waits
 * for, the hash of the copy, and the hash of the koine file somebody read. The hold covers exactly
 * those bytes. It fails when koine changes the file again, when the copy is edited, when the copy
 * already matches koine, and when none of its pins is held any more.
 */
import { createHash } from 'node:crypto';

import { DECLARED_LAGS } from '../versions.ts';
import declared from './held-schemas.json' with { type: 'json' };

export interface HeldSchema {
  /** The `SPEC_VERSIONS` rows whose implementation refreshes this copy. */
  rows: string[];
  /** SHA-256 of agora's copy. */
  copy: string;
  /** SHA-256 of the koine file that was read. */
  read: string;
}

/** Every declared hold, by file name. */
export const HELD_SCHEMAS: Readonly<Record<string, HeldSchema>> = declared.files;

/** What every run prints, so a hold is not forgotten; `undefined` when nothing is held. */
export function heldSchemasNotice(): string | undefined {
  const files = Object.keys(HELD_SCHEMAS);
  if (files.length === 0) return undefined;
  return (
    `${files.length} schema copies are HELD with those pins, and differ from koine's ` +
    `(read at koine ${declared.koine}, schemas/src/conformance/held-schemas.json):\n  ${files.join('\n  ')}`
  );
}

/** Why `copy` may not stand beside koine's `current` file, or `undefined` when it may. */
export function schemaCopyProblem(
  file: string,
  copy: Uint8Array,
  current: Uint8Array,
  held: HeldSchema | undefined = HELD_SCHEMAS[file],
  lags: object = DECLARED_LAGS,
): string | undefined {
  const [ours, theirs] = [sha256(copy), sha256(current)];
  if (held === undefined) {
    return ours === theirs ? undefined : 'differs from koine, and is not declared in held-schemas.json';
  }
  if (ours === theirs) return 'matches koine but is still declared held: delete its entry';
  if (theirs !== held.read) return 'is held, but koine has changed the file since it was read: read it again';
  if (ours !== held.copy) return 'is held, but the copy was edited: only the regenerator may change it';
  if (!held.rows.some((row) => row in lags)) {
    return `is held for ${held.rows.join(', ')}, and none of those pins is held any more: regenerate it`;
  }
  return undefined;
}

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}
