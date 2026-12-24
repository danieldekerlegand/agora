/** KCB §7.1 names a capability by `(name, version)`, so the explorer must tell two apart. */
import { createRegistry } from '@agora/registry';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { catalogue } from './catalogue.ts';
import { Explorer } from './Explorer.tsx';

afterEach(cleanup);

it('offers two versions of one capability, and sends the one that was picked', () => {
  const registry = createRegistry();
  const entry = { name: 'compose', outputs: [], cost: { est_units: 1 } };
  registry.register({
    kcb_version: '0.5.9',
    identity: 'orchestrator:agent:composer',
    endpoints: { mcp: 'https://c.example/mcp' },
    capabilities: [
      {
        ...entry,
        version: '1.2.0',
        deprecated: true,
        binding: { tool: 'compose' },
        inputs: [{ plane: 'knowledge', shape: 'mood' }],
      },
      {
        ...entry,
        version: '2.0.0',
        binding: { tool: 'compose_2' },
        inputs: [{ plane: 'knowledge', shape: 'score' }],
      },
    ],
  });
  const onSend = vi.fn();
  render(<Explorer providers={catalogue({ registry })} busy={false} onSend={onSend} />);

  const picker = screen.getByRole('combobox', { name: /capability/ });
  expect([...picker.querySelectorAll('option')].map((option) => option.textContent)).toEqual([
    'compose 1.2.0 (deprecated)',
    'compose 2.0.0',
  ]);
  fireEvent.change(picker, { target: { value: '1' } });
  expect(screen.getByRole('textbox', { name: /shape score/ })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'send' }));
  expect(onSend).toHaveBeenCalledWith(
    expect.objectContaining({ capability: 'compose', options: { tool: 'compose_2', capability_version: '2.0.0' } }),
  );
});
