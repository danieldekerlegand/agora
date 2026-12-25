import { messagesOnTopology, topologyOf } from '@agora/studio';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { Demo } from './Demo.tsx';
import { backbone, exchangeAt, probeAt, problems } from './sample.ts';

afterEach(cleanup);

describe('the sample fabric', () => {
  it('is read from the sample config without a complaint', () => {
    expect(problems).toEqual([]);
    expect(backbone.participants.length).toBeGreaterThan(1);
  });

  it('sends every exchange along a connection the config draws', () => {
    const exchanges = Array.from({ length: 60 }, (_, n) => exchangeAt(n, 1_000_000));
    const { messages, dropped } = messagesOnTopology(exchanges, topologyOf({ observed: backbone }));
    expect(dropped).toBe(0);
    expect(new Set(messages.map(({ edge }) => edge.to)).size).toBeGreaterThan(1);
    expect(new Set(exchanges.map(({ status }) => status))).toEqual(new Set(['ok', 'refused']));
  });

  it('has one peer that drops out and comes back', async () => {
    const answers = async (look: number) => {
      const probe = probeAt(look);
      const readings = backbone.connections.map((edge) =>
        probe({ identity: edge.to, endpoint: '' }, { ...edge, scope: 'external' } as never),
      );
      return (await Promise.all(readings)).filter((reading) => !reading?.answered).length;
    };
    expect(await Promise.all([0, 5, 8].map(answers))).toEqual([0, 1, 0]);
  });
});

describe('the demo page', () => {
  it('says it is sample data and opens with peers, health and messages', async () => {
    render(<Demo />);
    expect(screen.getByRole('note').textContent).toMatch(/sample data.*nothing is running/i);
    for (const { label } of backbone.participants) {
      expect(screen.getAllByText(label ?? '').length).toBeGreaterThan(0);
    }
    const flow = screen.getByRole('region', { name: 'message flow' });
    expect((await within(flow).findAllByRole('button')).length).toBeGreaterThan(0);
    await waitFor(() => expect(screen.getAllByText(/^up$/).length).toBeGreaterThan(0));
  });
});
