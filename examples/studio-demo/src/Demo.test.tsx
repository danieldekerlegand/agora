import { messagesOnTopology, topologyOf } from '@agora/studio';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Demo } from './Demo.tsx';
import { backbone, exchangeAt, PER_LOOK, probeAt, problems } from './sample.ts';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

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
  });

  it('has one peer that drops out and comes back, and sends it nothing meanwhile', async () => {
    const edge = topologyOf({ observed: backbone }).edges[0]!;
    const downAt = async (look: number) => {
      const probe = probeAt(look);
      const peers = backbone.participants.map(({ identity }) => identity);
      const answers = await Promise.all(peers.map((identity) => probe({ identity, endpoint: '' }, edge)));
      return peers.filter((_, at) => !answers[at]?.answered);
    };
    const downs = [];
    for (let look = 0; look < 16; look++) {
      const down = await downAt(look);
      downs.push(down.length);
      for (let n = look * PER_LOOK; n < (look + 1) * PER_LOOK; n++) {
        expect(down).not.toContain(exchangeAt(n, 0).callee);
      }
    }
    expect(downs).toEqual([0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 1, 1, 1]);
  });
});

describe('the demo page', () => {
  it('says it is sample data and opens with peers, health and messages', async () => {
    render(<Demo />);
    expect(screen.getByRole('note').textContent).toMatch(/sample data.*nothing is running/i);
    for (const { label } of backbone.participants) {
      expect(screen.getAllByTitle(label ?? '').length).toBeGreaterThan(0);
    }
    const flow = screen.getByRole('region', { name: 'message flow' });
    expect((await within(flow).findAllByRole('button')).length).toBeGreaterThan(0);
    await waitFor(() => expect(screen.getAllByText(/^up$/).length).toBeGreaterThan(0));
  });

  it('shows no message reaching a peer while it reads as down', { timeout: 20_000 }, async () => {
    vi.useFakeTimers();
    render(<Demo />);
    const text = (name: string) => screen.getByRole('region', { name, hidden: true }).textContent ?? '';
    const calls = () => /classify\.sentiment (\d+) call/.exec(text('Capabilities used'))?.[1];
    const total = () => Number(/Messages(\d\d)/.exec(text('at a glance'))?.[1]);
    const down = () => document.querySelector('.studio-connection-down');
    const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

    for (let n = 0; n < 60 && !down(); n++) await pass(600);
    const [atOutage, before] = [calls(), total()];
    expect(atOutage).toBeDefined();
    for (let n = 0; n < 10; n++) await pass(600);
    expect(down()).not.toBeNull();
    expect(calls()).toBe(atOutage);
    expect(total()).toBeGreaterThan(before);

    for (let n = 0; n < 60 && calls() === atOutage; n++) await pass(600);
    expect(calls()).not.toBe(atOutage);
    expect(down()).toBeNull();

    // It keeps the last sixty, however long the page is open.
    for (let n = 0; n < 120; n++) await pass(600);
    expect(total()).toBe(60);
  });
});
