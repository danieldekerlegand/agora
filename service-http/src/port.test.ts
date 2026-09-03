import { describe, expect, it } from 'vitest';

import { parsePort } from './port.ts';

describe('a port out of the environment', () => {
  it('takes the default when the variable is unset or empty', () => {
    expect(parsePort(undefined, 8787, 'AGORA_X_PORT')).toBe(8787);
    expect(parsePort('', 8787, 'AGORA_X_PORT')).toBe(8787);
    expect(parsePort('   ', 8787, 'AGORA_X_PORT')).toBe(8787);
  });

  it('reads a configured port, whitespace and all', () => {
    expect(parsePort('9000', 8787, 'AGORA_X_PORT')).toBe(9000);
    expect(parsePort(' 9000 ', 8787, 'AGORA_X_PORT')).toBe(9000);
  });

  it('accepts 0, which asks the OS for an ephemeral port', () => {
    expect(parsePort('0', 8787, 'AGORA_X_PORT')).toBe(0);
  });

  it('REFUSES a value that is not a port rather than falling back', () => {
    // The whole point: a silent fall-back binds the default and looks healthy while nothing
    // can reach the service. The message names the variable, because the operator set it.
    for (const bad of ['http', '-1', '65536', '80.5', 'NaN']) {
      expect(() => parsePort(bad, 8787, 'AGORA_X_PORT')).toThrow(/AGORA_X_PORT must be a valid/);
    }
  });
});
