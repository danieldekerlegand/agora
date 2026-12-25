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

  const picker = screen.getByRole('combobox', { name: /capability/i });
  expect([...picker.querySelectorAll('option')].map((option) => option.textContent)).toEqual([
    'compose 1.2.0 (deprecated)',
    'compose 2.0.0',
  ]);
  fireEvent.change(picker, { target: { value: '1' } });
  expect(screen.getByRole('textbox', { name: /shape score/ })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  expect(onSend).toHaveBeenCalledWith(
    expect.objectContaining({ capability: 'compose', options: { tool: 'compose_2', capability_version: '2.0.0' } }),
  );
});

it('can send to an entry with no version or binding beside one served elsewhere', () => {
  const registry = createRegistry();
  const composer = {
    kcb_version: '0.5.9',
    identity: 'orchestrator:agent:composer',
    endpoints: { mcp: 'https://c.example/mcp' },
    capabilities: [
      { name: 'compose', version: '2.0.0', binding: { endpoint: 'https://c.example/mcp/v2' } },
      { name: 'compose' },
    ],
  };
  registry.register(composer);
  registry.register({
    ...composer,
    identity: 'orchestrator:agent:mixer',
    capabilities: [{ name: 'mix' }, { name: 'master' }],
  });
  const onSend = vi.fn();
  render(<Explorer providers={catalogue({ registry })} busy={false} onSend={onSend} />);
  const provider = screen.getByRole('combobox', { name: /provider/i });
  const capability = () => screen.getByRole('combobox', { name: /capability/i });

  fireEvent.change(provider, { target: { value: 'orchestrator:agent:composer' } });
  fireEvent.change(capability(), { target: { value: '1' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  expect(onSend).toHaveBeenLastCalledWith(
    expect.objectContaining({
      capability: 'compose',
      options: { tool: 'compose', capability_version: '0.0.0' },
    }),
  );

  // Another provider starts at its own first entry, and a name it uses once needs no options.
  fireEvent.change(provider, { target: { value: 'orchestrator:agent:mixer' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  expect(onSend).toHaveBeenLastCalledWith(expect.objectContaining({ capability: 'mix' }));
  expect(onSend.mock.lastCall?.[0]).not.toHaveProperty('options');
});
