/**
 * Everything that went wrong while Studio was reading, in one place, with what to do about it.
 *
 * Whatever was read before still shows below: a lookup that failed is not a fabric that emptied.
 */
import type { ReactNode } from 'react';

import { counted } from './format.ts';

export interface ProblemsProps {
  /** Why discovery could not be read, in its own words. */
  discovery?: string | undefined;
  /** Why the connections could not be checked. */
  watching?: string | undefined;
  /** Whether discovery had answered before, so that its last answer is what is on the page. */
  answered?: boolean;
  /** What could not be read in the config. */
  config: readonly string[];
}

export function Problems({ discovery, watching, answered = false, config }: ProblemsProps) {
  const count = [discovery, watching].filter(Boolean).length + config.length;
  if (count === 0) return null;
  return (
    <section className="studio-problems" aria-labelledby="studio-problems-title">
      <h2 id="studio-problems-title">
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M8 1.5 15 14H1zM8 6v4M8 12v.5" />
        </svg>
        {counted(count, 'problem')}
      </h2>
      {discovery ? (
        <Problem
          title="Discovery did not answer"
          said={discovery}
          next={`Is the registry running? Below is ${answered ? 'its last answer' : 'what your config says'}.`}
        />
      ) : null}
      {watching ? (
        <Problem
          title="The connections could not be checked"
          said={watching}
          next="Each status below is from the last check that worked."
        />
      ) : null}
      {config.length > 0 ? (
        <section aria-label="config problems">
          <h3>{counted(config.length, 'part')} of your config not read</h3>{' '}
          <p>Fix it and reload the page. Everything else in it is shown.</p>
          <Listed items={config.slice(0, SHOWN)} />
          {config.length > SHOWN ? (
            <details>
              <summary>and {config.length - SHOWN} more</summary>
              <Listed items={config.slice(SHOWN)} />
            </details>
          ) : null}
        </section>
      ) : null}
    </section>
  );
}

/** How many parts of a config are named before the rest are folded away. */
const SHOWN = 3;

function Listed({ items }: { items: readonly string[] }) {
  return (
    <ul>
      {items.map((each) => (
        <li key={each}>{each}</li>
      ))}
    </ul>
  );
}

function Problem({ title, said, next }: { title: string; said: string; next: ReactNode }) {
  // The message says what failed and then why. The title already says what.
  const why = said.slice(said.indexOf(': ') + 2);
  return (
    <div role="alert">
      <h3>{title}</h3> <p>{next}</p>
      <p className="studio-said">{why}</p>
    </div>
  );
}
