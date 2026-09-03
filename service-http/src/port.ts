/**
 * A TCP port out of the environment.
 *
 * Every service in this tree binds `AGORA_<AREA>_PORT` and every one of them had its own copy
 * of this, comment for comment. The behaviour that matters is the refusal: a value that is not
 * a port is a **loud error**, never a fall-back to the default. A service that silently ignored
 * `AGORA_REGISTRY_PORT=http` would bind 8787 and look healthy while nothing could reach it,
 * which is the failure mode a default exists to avoid rather than to cause.
 *
 * Unset and empty both mean "not configured" and take the default. `0` is a real port — it asks
 * the OS for an ephemeral one, which is how the tests bind — so the range check starts there.
 */
export function parsePort(raw: string | undefined, fallback: number, name: string): number {
  const trimmed = raw?.trim();
  if (trimmed === undefined || trimmed === '') return fallback;
  const port = Number(trimmed);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`${name} must be a valid TCP port (0-65535), got ${JSON.stringify(raw)}`);
  }
  return port;
}
