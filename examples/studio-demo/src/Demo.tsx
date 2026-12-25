import { App } from '@agora/studio';
import { useEffect, useMemo, useRef, useState } from 'react';

import './Demo.css';
import {
  backbone,
  cards,
  EVERY_MS,
  exchangeAt,
  PER_LOOK,
  probeAt,
  problems,
  type Exchange,
} from './sample.ts';

/** How many had already crossed when the page opened. */
const BEFORE = 20;
/** How many exchanges stay in view of the analytics. */
const KEEP = 60;

/** A call is over by the time the first word of it arrives. */
const CALL_MS = 600;

export function Demo() {
  const [exchanges, setExchanges] = useState<readonly Exchange[]>(() =>
    Array.from({ length: BEFORE }, (_, n) => {
      const first = n - (n % PER_LOOK);
      return exchangeAt(n, Date.now() - CALL_MS - (BEFORE - 1 - first) * EVERY_MS);
    }),
  );
  const began = useRef(0);
  const [count, setCount] = useState(BEFORE);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (count % PER_LOOK === 0) began.current = Date.now() - CALL_MS;
      const next = exchangeAt(count, began.current);
      setExchanges((before) => [...before, next].slice(-KEEP));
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
