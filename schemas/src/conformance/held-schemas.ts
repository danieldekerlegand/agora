/**
 * The vendored koine schemas that wait with a held pin.
 *
 * A copy is refreshed by the change that implements it, so a row in `DECLARED_LAGS` can leave its
 * schema copy behind koine on purpose. `held-schemas.json` declares each one: the pins it waits
 * for, the hash of the copy, and the hash of the koine file somebody read. The hold covers exactly
 * those bytes. It fails when koine changes the file again, when the copy is edited, when the copy
 * already matches koine, and when any of its pins is no longer held.
 *
 * All seven end in one change, with the KINP, KGP and KFT pins: koine moved every schema's `$id`, so
 * a refreshed file no longer finds an old one. That change regenerates them, moves the base address
 * in `validator.ts`, the Python router's `artifact_validator.py` and the trainer's `schemas`, and
 * deletes the entries and the lags.
 */
import { createHash } from 'node:crypto';

import { DECLARED_LAGS } from '../versions.ts';
import declared from './held-schemas.json' with { type: 'json' };

export interface HeldSchema {
  /** The `SPEC_VERSIONS` rows with something in this file. It is refreshed when the first moves. */
  rows: string[];
  /** The koine commit the file was read at. */
  koine: string;
  /** SHA-256 of agora's copy. */
  copy: string;
  /** SHA-256 of the koine file that was read. */
  read: string;
}

/** Every declared hold, by file name. */
export const HELD_SCHEMAS: Readonly<Record<string, HeldSchema>> = declared.files;

/** What every run prints, so a hold is not forgotten; `undefined` when nothing is held. */
export function heldSchemasNotice(): string | undefined {
  const held = Object.entries(HELD_SCHEMAS);
  if (held.length === 0) return undefined;
  const lines = held.map(([file, { rows, koine }]) => `${file}: for ${rows.join(', ')}, read at koine ${koine}`);
  return (
    `${held.length} schema copies are HELD behind koine's by declaration ` +
    `(schemas/src/conformance/held-schemas.json):\n  ${lines.join('\n  ')}`
  );
}

/** Why `copy` may not stand beside koine's `current` file, or `undefined` when it may. */
export function schemaCopyProblem(
  file: string,
  copy: Uint8Array,
  current: Uint8Array,
  held: Omit<HeldSchema, 'koine'> | undefined = HELD_SCHEMAS[file],
  lags: object = DECLARED_LAGS,
): string | undefined {
  const [ours, theirs] = [sha256(copy), sha256(current)];
  if (held === undefined) {
    return ours === theirs ? undefined : 'differs from koine: regenerate it (npm run -w @agora/schemas regen:koine-schemas)';
  }
  if (ours === theirs) return 'matches koine but is still declared held: delete its entry';
  if (theirs !== held.read) return 'is held, but koine has changed the file since it was read: read it, then record its new hash and koine commit';
  if (ours !== held.copy) return 'is held, but the copy was edited: restore it';
  const moved = held.rows.filter((row) => !(row in lags));
  if (moved.length > 0) return `is held, but the ${moved.join(', ')} pin no longer is: regenerate it`;
  return undefined;
}

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}
