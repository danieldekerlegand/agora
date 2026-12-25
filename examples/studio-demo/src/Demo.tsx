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
const EVERY_MS = 1200;
/** How many had already crossed when the page opened. */
const BEFORE = 20;
/** How many exchanges stay in view of the analytics. */
const KEEP = 60;

export function Demo() {
  const [exchanges, setExchanges] = useState<readonly Exchange[]>(() =>
    Array.from({ length: BEFORE }, (_, n) => exchangeAt(n, Date.now() - (BEFORE - 1 - n) * EVERY_MS)),
  );
  const [count, setCount] = useState(BEFORE);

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
      <aside className="demo-banner" aria-label="about this page">
        <p role="note">
          <strong>Sample data.</strong> These participants are made up and nothing is running. Studio
          itself ships empty and draws the fabric you describe to it.
        </p>
      </aside>
      <App backbone={backbone} cards={cards} problems={problems} monitor={monitor} spans={exchanges} />
    </>
  );
}
