/** Every scenario on offer, and how each one last went. */
import { counted } from '@agora/studio/ui';

import type { ConformanceRun } from '../commons.ts';
import type { LibraryEntry } from '../scenarios/library.ts';
import { Mark, type MarkOf } from './Mark.tsx';

export type RunState =
  | { phase: 'running' }
  | { phase: 'done'; run: ConformanceRun }
  | { phase: 'error'; error: string };

const STANDS: Record<Exclude<MarkOf, 'refused' | 'skipped'>, string> = {
  pass: 'passed',
  fail: 'failed',
  running: 'running',
  waiting: 'not run yet',
};

function standing(state: RunState | undefined): keyof typeof STANDS {
  if (state === undefined) return 'waiting';
  if (state.phase === 'running') return 'running';
  return state.phase === 'done' && state.run.report.green ? 'pass' : 'fail';
}

export function Library({
  library,
  selected,
  runs,
  busy,
  onSelect,
  onRunAll,
}: {
  library: readonly LibraryEntry[];
  selected: string | undefined;
  runs: Readonly<Record<string, RunState>>;
  /** True while they are being run one after another. */
  busy: boolean;
  onSelect: (id: string) => void;
  onRunAll: () => void;
}) {
  const all = library.map((entry) => standing(runs[entry.scenario.id]));
  const count = (of: MarkOf): number => all.filter((each) => each === of).length;
  const failed = count('fail');
  const left = count('waiting') + count('running');
  const groups = [
    { name: 'Samples', entries: library.filter((entry) => entry.source === undefined) },
    { name: 'From the specifications', entries: library.filter((entry) => entry.source !== undefined) },
  ];
  return (
    <nav aria-label="scenario library" className="library">
      <div className="library-head">
        <h2>{counted(library.length, 'scenario')}</h2>
        <button type="button" className="studio-button" disabled={busy} onClick={onRunAll}>
          {busy ? 'Running…' : 'Run all'}
        </button>
        <p role="status">
          {failed > 0 && <b className="is-fail">{failed} failed, </b>}
          {count('pass')} passed{left > 0 && `, ${left} not run yet`}
        </p>
        <div className="progress" aria-hidden="true">
          {all.map((each, index) => (
            <i key={index} className={`is-${each}`} />
          ))}
        </div>
      </div>
      {groups
        .filter((group) => group.entries.length > 0)
        .map((group) => (
          <section key={group.name} aria-label={group.name}>
            <h3>{group.name}</h3>
            <ul>
              {group.entries.map(({ scenario }) => {
                const state = runs[scenario.id];
                const stands = standing(state);
                return (
                  <li key={scenario.id}>
                    <button
                      type="button"
                      aria-current={scenario.id === selected}
                      onClick={() => onSelect(scenario.id)}
                    >
                      <Mark of={stands} />
                      <span className="entry-title">{scenario.title}</span>
                      <span className="entry-id" data-id={scenario.id}>
                        <code>{scenario.id}</code>
                        <span className="studio-hidden">, {STANDS[stands]}</span>
                        {state?.phase === 'done' && (
                          <span>{counted(state.run.report.assertions.length, 'check')}</span>
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
    </nav>
  );
}
