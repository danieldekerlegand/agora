/**
 * What a run of a scenario came to: whether it held, then what was checked, then what happened.
 *
 * A check and the traffic it rests on are one click apart in both directions, because a verdict
 * nobody can audit is an opinion (KCS §4.4).
 */
import { useState, type ReactNode } from 'react';

import { CopyButton, counted, Identity, Json } from '@agora/studio/ui';
import type { ScenarioDocument } from '@agora/schemas';

import type { ConformanceRun } from '../commons.ts';
import { routings, type AssertionOutcome, type ConformanceReport } from '../kcs/outcome.ts';
import { Detail, Log, Way } from './Log.tsx';
import { Mark } from './Mark.tsx';
import { actsOf, outcomeOf, phrase, standingOf, unit, type Act } from './read.ts';
import { RunMap } from './RunMap.tsx';

const TABS = ['checks', 'steps', 'participants', 'log'] as const;
type Tab = (typeof TABS)[number];

export interface ReportProps {
  run: ConformanceRun;
  scenario: ScenarioDocument;
  /** What the scenario proves, in a line. */
  summary?: string | undefined;
  /** The koine document it encodes. */
  source?: string | undefined;
  onAgain: () => void;
}

export function Report({ run, scenario, summary, source, onAgain }: ReportProps) {
  const { report, discovery, archive } = run;
  const acts = actsOf(report, scenario);
  const checks = report.assertions;
  const broken = checks.find((check) => !check.ok);
  const [tab, setTab] = useState<Tab>('checks');
  const [picked, setPicked] = useState(broken?.id ?? checks[0]?.id ?? acts[0]?.step.id);

  const pick = (id: string): void => {
    setPicked(id);
    setTab(checks.some((check) => check.id === id) ? 'checks' : 'steps');
  };
  const openTab = (next: Tab): void => {
    setTab(next);
    if (next === 'checks') setPicked(broken?.id ?? checks[0]?.id);
    if (next === 'steps') setPicked(acts[0]?.step.id);
  };

  const check = checks.find((each) => each.id === picked);
  const act = acts.find((each) => each.step.id === picked);
  const counts: Record<Tab, number> = {
    checks: checks.length,
    steps: acts.length,
    participants: report.participants.length,
    log: report.observations.length,
  };
  const names: Record<Tab, string> = {
    checks: 'Checks',
    steps: 'Steps',
    participants: 'Participants',
    log: 'Everything recorded',
  };

  return (
    <section aria-label="conformance report" className="report">
      <Head
        title={report.title}
        verdict={<Verdict green={report.green} />}
        summary={summary}
        action={
          <button type="button" className="studio-button" onClick={onAgain}>
            Run again
          </button>
        }
      >
        <span data-testid="report-scenario">{report.scenario}</span>
        {source !== undefined && <span>{source}</span>}
        <span className="address">
          report <code data-testid="report-id">{archive.report_id}</code>
          <CopyButton text={archive.report_id} what="the report's address" />
        </span>
      </Head>

      <WentWrong report={report} problems={discovery.problems} acts={acts} onStep={pick} />
      <Tiles report={report} acts={acts} />
      <RunMap
        acts={acts}
        checks={checks}
        participants={report.participants}
        picked={picked}
        onPick={pick}
      />

      <section className="studio-panel findings" aria-label="findings">
        <div className="tabs" role="group" aria-label="what to list">
          {TABS.map((each) => (
            <button key={each} type="button" aria-pressed={each === tab} onClick={() => openTab(each)}>
              {names[each]} <span className="count">{counts[each]}</span>
            </button>
          ))}
        </div>
        {tab === 'log' && <Log entries={report.observations} onStep={pick} />}
        {tab === 'participants' && <Participants report={report} acts={acts} />}
        {tab === 'checks' && (
          <div className="split">
            <ul aria-label="assertions" className="rows">
              {checks.map((each) => (
                <li key={each.id} className={each.ok ? 'pass' : 'fail'}>
                  <button type="button" aria-current={each.id === picked} onClick={() => pick(each.id)}>
                    <Mark of={each.ok ? 'pass' : 'fail'} />
                    <span className="row-name">{phrase(each.id)}</span>
                    <span className="row-more">{each.detail}</span>
                  </button>
                </li>
              ))}
            </ul>
            {check !== undefined && (
              <CheckDetail
                key={check.id}
                check={check}
                why={report.steps.find((step) => step.id === check.id)?.title}
                acts={acts}
                onStep={pick}
              />
            )}
          </div>
        )}
        {tab === 'steps' && (
          <div className="split">
            <ol aria-label="steps" className="rows">
              {acts.map((each) => (
                <li key={each.step.id} className={each.step.status}>
                  <button
                    type="button"
                    aria-current={each.step.id === picked}
                    onClick={() => pick(each.step.id)}
                  >
                    <Mark of={standingOf(each.step)} />
                    <span className="row-name">
                      <span className="studio-number">{each.number}.</span> {phrase(each.step.id)}
                    </span>
                    <span className="row-more">
                      <b>{each.step.kind}</b> {each.who} · {outcomeOf(each.step)}
                    </span>
                  </button>
                </li>
              ))}
            </ol>
            {act !== undefined && (
              <StepDetail key={act.step.id} act={act} report={report} onCheck={pick} />
            )}
          </div>
        )}
      </section>
    </section>
  );
}

export function Verdict({ green }: { green: boolean }) {
  return (
    <span className={green ? 'verdict is-pass' : 'verdict is-fail'}>
      <Mark of={green ? 'pass' : 'fail'} />
      <span data-testid="verdict">{green ? 'Passed' : 'Failed'}</span>
    </span>
  );
}

/** What ran and what came of it. The same shape while it runs and once it has. */
export function Head({
  title,
  verdict,
  summary,
  action,
  children,
}: {
  title: string;
  verdict: ReactNode;
  summary?: string | undefined;
  action?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="run-head">
      <div className="run-title">
        <h2>{title}</h2>
        {verdict}
        {action}
      </div>
      {summary !== undefined && summary !== title && <p>{summary}</p>}
      <p className="run-ids">{children}</p>
    </header>
  );
}

/** Why it is red, before anything else: what could not be reached, then the first step to fail. */
function WentWrong({
  report,
  problems,
  acts,
  onStep,
}: {
  report: ConformanceReport;
  problems: readonly string[];
  acts: readonly Act[];
  onStep: (id: string) => void;
}) {
  const failed = acts.filter(({ step }) => step.status === 'failed');
  if (problems.length === 0 && failed.length === 0) return null;
  const [first] = failed;
  return (
    <div className="trouble" role="alert">
      <h3>{report.green ? 'Something could not be reached' : 'What went wrong'}</h3>
      {problems.map((problem) => (
        <p key={problem}>{problem}</p>
      ))}
      {first !== undefined && (
        <p>
          <button type="button" className="studio-link" onClick={() => onStep(first.step.id)}>
            Step {first.number}, {phrase(first.step.id).toLowerCase()}
          </button>
          , failed: {first.step.error ?? first.step.refused?.reason}
        </p>
      )}
      {failed.length > 1 && <p>{counted(failed.length - 1, 'later step')} failed too.</p>}
    </div>
  );
}

/** An amount as a headline: the number, then its unit in smaller type. */
export function Amount({ units, currency }: { units: number; currency: string }) {
  return (
    <>
      {units} <small>{unit(currency)}</small>
    </>
  );
}

export function Tile({ name, value, children }: { name: string; value: ReactNode; children?: ReactNode }) {
  return (
    <div className="studio-tile">
      <h3>{name}</h3>
      <p className="studio-value">{value}</p>
      <p className="studio-tile-more">{children}</p>
    </div>
  );
}

function Tiles({ report, acts }: { report: ConformanceReport; acts: readonly Act[] }) {
  const held = report.assertions.filter((check) => check.ok).length;
  const how = (standing: string): number =>
    acts.filter(({ step }) => standingOf(step) === standing).length;
  const refused = how('refused');
  const failed = how('fail');
  const absent = report.participants.filter((each) => each.stubbed).length;
  const missing = report.participants.filter((each) => !each.stubbed && !each.discovered).length;
  const cast = report.participants.length;
  const routed = routings(report);
  const currencies = [...new Set(routed.map((each) => each.currency))];
  return (
    <div className="studio-tiles" aria-label="at a glance" role="region">
      <Tile name="Checks that held" value={<>{held} <small>of {report.assertions.length}</small></>}>
        {report.assertions.length - held === 0
          ? 'none failed'
          : `${report.assertions.length - held} did not`}
      </Tile>
      <Tile name="Steps" value={acts.length}>
        {failed > 0
          ? `${failed} failed`
          : refused > 0
            ? `${refused} refused, as ${refused === 1 ? 'it' : 'they'} should be`
            : 'all answered'}
      </Tile>
      <Tile name="Participants" value={cast}>
        {missing > 0
          ? `${missing} not found`
          : absent === 0
            ? 'dialed directly'
            : absent === cast
              ? 'recordings stood in for all of them'
              : `recordings stood in for ${absent}`}
      </Tile>
      <Tile
        name="Spent"
        value={
          routed.length === 0
            ? '–'
            : currencies.map((currency) => (
                <Amount
                  key={currency}
                  units={routed
                    .filter((each) => each.currency === currency)
                    .reduce((sum, each) => sum + each.actualUnits, 0)}
                  currency={currency}
                />
              ))
        }
      >
        {routed.length === 0
          ? 'no model was called'
          : `${counted(routed.length, 'routed call')}, ${[...new Set(routed.map((each) => each.tier))].join(', ')} tier`}
      </Tile>
    </div>
  );
}

function CheckDetail({
  check,
  why,
  acts,
  onStep,
}: {
  check: AssertionOutcome;
  why: string | undefined;
  acts: readonly Act[];
  onStep: (id: string) => void;
}) {
  const rests = acts.filter((act) => check.support.some((entry) => entry.step === act.step.id));
  return (
    <article className="detail" aria-label="check">
      <p className="detail-kind">
        <Mark of={check.ok ? 'pass' : 'fail'} />
        {check.ok ? 'Held' : check.pending ? 'Cannot be judged yet, so it does not count as held' : 'Did not hold'}
      </p>
      <h3>{phrase(check.id)}</h3>
      <p className="found">{check.detail}</p>
      {why !== undefined && (
        <>
          <h4>Why it is checked</h4>
          <Prose>{why}</Prose>
        </>
      )}
      <h4>Rests on</h4>
      <div data-testid={`support-${check.id}`}>
        {rests.length === 0 ? (
          <p>{check.support.length === 0 ? 'Nothing recorded.' : 'What was found before the first step.'}</p>
        ) : (
          <StepLinks acts={rests} onStep={onStep} />
        )}
      </div>
      <h4>Predicate</h4>
      <p>
        <code>{check.predicate}</code>{' '}
        {check.extension === undefined
          ? 'from KCS §5'
          : 'is a console extension. Not KCS §5, so another console may not know it.'}
      </p>
      {check.extension !== undefined && <p className="clause">{check.extension}</p>}
      {check.args.length > 0 && (
        <pre>
          <Json text={JSON.stringify(check.args, null, 2)} />
        </pre>
      )}
    </article>
  );
}

/** A scenario's own words, which set code in backticks. */
function Prose({ children }: { children: string }) {
  return (
    <p>
      {children.split('`').map((part, index) =>
        index % 2 === 1 ? <code key={index}>{part}</code> : part,
      )}
    </p>
  );
}

/** Enough of them to be useful. A check that rests on the whole run says so instead. */
const SHOWN = 8;

function StepLinks({ acts, onStep }: { acts: readonly Act[]; onStep: (id: string) => void }) {
  return (
    <>
      <ul className="links">
        {acts.slice(0, SHOWN).map((act) => (
          <li key={act.step.id}>
            <button type="button" className="studio-link" onClick={() => onStep(act.step.id)}>
              {act.number}. {phrase(act.step.id)}
            </button>
          </li>
        ))}
      </ul>
      {acts.length > SHOWN && <p>and {counted(acts.length - SHOWN, 'more step')}, lit on the map</p>}
    </>
  );
}

function StepDetail({
  act,
  report,
  onCheck,
}: {
  act: Act;
  report: ConformanceReport;
  onCheck: (id: string) => void;
}) {
  const { step, who, number, recorded } = act;
  const routed = routings(report).find((each) => each.step === step.id);
  const answer = step.result?.raw ?? step.output;
  const resting = report.assertions.filter((check) =>
    check.support.some((entry) => entry.step === step.id),
  );
  return (
    <article className="detail" aria-label="step">
      <p className="detail-kind">
        <Mark of={standingOf(step)} />
        Step {number} · {step.kind} · {outcomeOf(step)}
      </p>
      <h3>{phrase(step.id)}</h3>
      <Identity>{who}</Identity>
      {step.error !== undefined && <p className="found refusal">{step.error}</p>}
      {step.refused !== undefined && <p className="found">“{step.refused.reason}”</p>}
      {step.title !== undefined && (
        <>
          <h4>What it does</h4>
          <Prose>{step.title}</Prose>
        </>
      )}
      {routed !== undefined && (
        <dl className="facts">
          <dt>Served by</dt>
          <dd>
            <span data-testid={`tier-${step.id}`}>{routed.tier}</span> tier
            {routed.model === undefined ? '' : `, ${routed.model}`}
          </dd>
          <dt>Spent</dt>
          <dd>
            <span data-testid={`cost-${step.id}`}>{routed.actualUnits} {unit(routed.currency)}</span>
            {routed.budgetUnits === null ? ', no ceiling set' : ` of ${routed.budgetUnits} allowed`}
          </dd>
        </dl>
      )}
      <h4>Recorded</h4>
      {recorded.length === 0 && <p>Nothing. It never left the console.</p>}
      <ul className="recorded">
        {recorded.map((entry) => (
          <li key={entry.seq}>
            <Way of={entry.direction} />
            <Detail detail={entry.detail} />
          </li>
        ))}
      </ul>
      {resting.length > 0 && (
        <>
          <h4>{counted(resting.length, 'check')} rest{resting.length === 1 ? 's' : ''} on it</h4>
          <ul className="links">
            {resting.map((check) => (
              <li key={check.id}>
                <button type="button" className="studio-link" onClick={() => onCheck(check.id)}>
                  {phrase(check.id)}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {answer !== undefined && answer !== null && (
        <>
          <h4>Answer</h4>
          <pre>
            <Json text={JSON.stringify(answer, null, 2)} />
          </pre>
        </>
      )}
    </article>
  );
}

function Participants({ report, acts }: { report: ConformanceReport; acts: readonly Act[] }) {
  return (
    <ul className="cast">
      {report.participants.map((each) => (
        <li key={each.identity}>
          <Mark of={each.stubbed ? 'refused' : each.discovered ? 'pass' : 'fail'} />
          <div>
            <Identity>{each.identity}</Identity>
            <p>
              {each.endpoint === undefined ? '' : `${each.endpoint}: `}
              {each.note}
            </p>
          </div>
          <span className="studio-note">
            {counted(acts.filter((act) => act.who === each.identity).length, 'step')}
          </span>
        </li>
      ))}
    </ul>
  );
}
