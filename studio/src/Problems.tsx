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
  /** What could not be read in the config. */
  config: readonly string[];
}

export function Problems({ discovery, watching, config }: ProblemsProps) {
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
          next="Check that the registry is running and can be reached from here. Until it answers, you are looking at its last answer, or at your config."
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
          <h3>Some of your config was not read</h3>
          <ul>
            {config.map((each) => (
              <li key={each}>{each}</li>
            ))}
          </ul>
          <p>Fix these in the config and reload the page. Everything else in it is shown.</p>
        </section>
      ) : null}
    </section>
  );
}

function Problem({ title, said, next }: { title: string; said: string; next: ReactNode }) {
  // The message says what failed and then why. The title already says what.
  const why = said.slice(said.indexOf(': ') + 2);
  return (
    <div role="alert">
      <h3>{title}</h3>
      <p className="studio-said">{why}</p>
      <p>{next}</p>
    </div>
  );
}
