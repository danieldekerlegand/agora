import { App } from '@agora/studio';
import { useEffect, useMemo, useState } from 'react';

import './Demo.css';
import {
  backbone,
  cards,
  exchangeAt,
  PER_LOOK,
  probeAt,
  problems,
  type Exchange,
} from './sample.ts';

/** How often something crosses the fabric. */
const EVERY_MS = 600;
/** How many exchanges stay in view of the analytics. */
const KEEP = 60;
/** How many it opens with: as many as the message list leaves room for. */
const OPENING = 2;

export function Demo() {
  const [exchanges, setExchanges] = useState<readonly Exchange[]>(() =>
    Array.from({ length: OPENING }, (_, n) => exchangeAt(n, Date.now() - (OPENING - n) * EVERY_MS)),
  );
  const [count, setCount] = useState(OPENING);

  useEffect(() => {
    const timer = setTimeout(() => {
      setExchanges((before) => [...before, exchangeAt(count, Date.now())].slice(-KEEP));
      setCount(count + 1);
    }, EVERY_MS);
    return () => clearTimeout(timer);
  }, [count]);

  // A new object is how a host tells Studio to look again.
  const look = Math.floor(count / PER_LOOK);
  const monitor = useMemo(() => ({ probe: probeAt(look) }), [look]);

  return (
    <>
      <p className="demo-banner" role="note">
        <strong>Sample data.</strong> These participants are made up and nothing is running. Studio
        itself ships empty and draws the fabric you describe to it.
      </p>
      <App backbone={backbone} cards={cards} problems={problems} monitor={monitor} spans={exchanges} />
    </>
  );
}
