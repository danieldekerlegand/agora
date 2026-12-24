/**
 * The readers — small, total functions that turn an untrusted wire value into a typed one.
 *
 * Every one of them answers "what if it isn't?" with a value rather than a throw, because they
 * run while the console is *summarising* traffic for the log: a malformed frame is an
 * observation to record, not a reason the run cannot continue. Four modules had grown private
 * copies of these three between them (`facts.ts`/`spans.ts`, now `exchange.ts`, `a2a-wire.ts`/`mcp-wire.ts`), and
 * two implementations of one reader is how a summary starts disagreeing with itself.
 */
import type { Json } from '@agora/schemas';

/** A string, or nothing — never a coercion, which would invent a value the peer did not send. */
export function readString(value: Json | undefined): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

/** The string members of a list, dropping the rest. A non-list is an empty list, not an error. */
export function strings(value: Json | undefined): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((entry): entry is string => typeof entry === 'string');
}

/**
 * The content address inside a URI, normalised to `algo:hex` — KMI §7's id, however the peer
 * spelled it (`sha256-…` in a URL path, `blake3:…` in a resource uri).
 */
export function digestFromUri(uri: string | undefined): string | undefined {
  if (uri === undefined) return undefined;
  const match = /(sha256|sha512|blake3)[-:]([0-9a-fA-F]{8,})/.exec(uri);
  return match === null ? undefined : `${match[1]}:${match[2]}`;
}
