/**
 * A made-up fabric for Studio to watch: who is on it, how each peer answers, what passes between
 * them.
 *
 * The cast is a config file, read the way Studio reads anyone's. Nothing is dialled and nothing is
 * running: the readings and the exchanges below are scripted, and they name peers only as the
 * config does, so editing the config is enough to change the demo.
 */
import { readStudioConfig, type AppProps, type ConnectionProbe } from '@agora/studio';

import config from '../../local-inference/configs/whole-cast.studio.json';

export type Exchange = NonNullable<AppProps['spans']>[number];

export const { backbone, cards, problems } = readStudioConfig(config);

/** The connections a watcher could dial: those whose far end says where it answers. */
const served = backbone.connections.flatMap((link) => {
  const callee = backbone.participants.find((peer) => peer.identity === link.to);
  return callee?.endpoints ? [{ ...link, callee }] : [];
});

/** Some variety that is the same on every run: 0 to 1, from a peer's name and a count. */
function wobble(seed: string, n: number): number {
  let hash = n * 7919;
  for (const letter of seed) hash = (hash * 31 + letter.charCodeAt(0)) >>> 0;
  return (hash % 97) / 96;
}

/** How many exchanges go by between looks at the fabric. They are the steps of one call. */
export const PER_LOOK = 4;

/** One peer drops out for a few looks and then comes back. */
const isDown = (identity: string, look: number): boolean =>
  identity === served[1]?.to && look % 8 >= 5;

/** How each peer answers, `look` looks in. */
export function probeAt(look: number): ConnectionProbe {
  return ({ identity }) =>
    isDown(identity, look)
      ? { answered: false, reason: 'connection refused' }
      : { answered: true, status: 200, latencyMs: Math.round(4 + 30 * wobble(identity, look)) };
}

/** The `n`th exchange on the fabric, ending at `now`. Nothing is sent to a peer that is down. */
export function exchangeAt(n: number, now: number): Exchange {
  const look = Math.floor(n / PER_LOOK);
  const up = served.filter(({ to }) => !isDown(to, look));
  const link = up[(n % PER_LOOK) % up.length];
  if (!link) throw new Error('studio-demo: the sample config has no connection to show');
  const took = Math.round(20 + 160 * wobble(link.to, n));
  return {
    verb: 'invoke',
    capability: { name: link.callee.capabilities?.[0] ?? 'sample' },
    caller: link.from,
    callee: link.to,
    world: null,
    status: 'ok',
    spend: { budget_units: 1 + (n % 4), unit: 'example:credit' },
    started_at: new Date(now - took).toISOString(),
    ended_at: new Date(now).toISOString(),
    refs: [],
    trace: { trace_id: `sample-${look}` },
    defects: [],
  };
}
