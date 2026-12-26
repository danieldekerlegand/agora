/**
 * The one exchange a hand-composed request produced, in full.
 *
 * A scenario report summarises. An operator who composed a request is asking what exactly it
 * said, so the request and the provider's own body are here word for word, above the same log
 * every run gets. For `fetch` and `resolve` there is no body, and the bound result stands in.
 */
import { useState } from 'react';

import { CopyButton, counted, Json } from '@agora/studio/ui';

import type { ConformanceRun } from '../commons.ts';
import { routings } from '../kcs/outcome.ts';
import { Log } from '../report/Log.tsx';
import { Mark } from '../report/Mark.tsx';
import { Amount, Tile } from '../report/Report.tsx';
import { MANUAL_STEP_ID, type ManualRequest } from './request.ts';

/** What was asked, of whom. */
export function titleOf(request: ManualRequest): string {
  switch (request.verb) {
    case 'invoke':
      return `${request.capability}, asked of ${request.participant}`;
    case 'fetch':
      return `An asset, fetched from ${request.participant}`;
    case 'resolve':
      return `Who is ${request.ref.id ?? request.ref.name ?? 'this'}?`;
  }
}

export function Answer({ run, request }: { run: ConformanceRun; request: ManualRequest }) {
  const { report, discovery, archive } = run;
  const [side, setSide] = useState<'answer' | 'request'>('answer');
  const step = report.steps.find((entry) => entry.id === MANUAL_STEP_ID);
  const answer = step?.result?.raw ?? step?.output ?? null;
  const [routed] = routings(report);
  const text = JSON.stringify(side === 'answer' ? answer : request, null, 2);
  const outcome =
    step?.refused !== undefined ? 'Refused' : step?.status === 'passed' ? 'Answered' : 'Failed';
  const [asked] = report.participants;

  return (
    <section aria-label="conformance report" className="report">
      <header className="run-head">
        <div className="run-title">
          <h2>{titleOf(request)}</h2>
          <span className={outcome === 'Answered' ? 'verdict is-pass' : 'verdict is-fail'}>
            <Mark of={outcome === 'Answered' ? 'pass' : 'fail'} />
            <span data-testid="verdict">{outcome}</span>
          </span>
        </div>
        <p className="run-ids">
          <span data-testid="report-scenario">{report.scenario}</span>
          {report.stubbed && <span>a recording stood in for the provider</span>}
          <span className="address">
            report <code data-testid="report-id">{archive.report_id}</code>
            <CopyButton text={archive.report_id} what="the report's address" />
          </span>
        </p>
      </header>

      {(discovery.problems.length > 0 || step?.error !== undefined) && (
        <div role="alert" className="trouble">
          {discovery.problems.map((problem) => (
            <p key={problem}>{problem}</p>
          ))}
          {step?.error !== undefined && <p>{step.error}</p>}
        </div>
      )}

      <div className="studio-tiles">
        <Tile
          name="Access"
          value={step?.refused === undefined ? (outcome === 'Answered' ? 'Allowed' : 'Not stated') : `Refused ${step.refused.status}`}
        >
          <span data-testid="manual-grant">
            {step?.refused === undefined
              ? outcome === 'Answered'
                ? 'the call was served'
                : 'nothing refused it'
              : step.refused.reason}
          </span>
        </Tile>
        <Tile
          name="Served by"
          value={<span data-testid={`tier-${MANUAL_STEP_ID}`}>{routed?.tier ?? '–'}</span>}
        >
          {routed === undefined ? 'no tier stated' : (routed.model ?? routed.provider)}
        </Tile>
        <Tile
          name="Spent"
          value={
            <span data-testid={`cost-${MANUAL_STEP_ID}`}>
              {routed === undefined ? (
                '–'
              ) : (
                <Amount units={routed.actualUnits} currency={routed.currency} />
              )}
            </span>
          }
        >
          {routed === undefined
            ? 'no cost stated'
            : routed.budgetUnits === null
              ? 'no ceiling set'
              : `of ${routed.budgetUnits} allowed`}
        </Tile>
        <Tile name="Recorded" value={counted(report.observations.length, 'record')}>
          {asked?.endpoint ?? 'no address was dialed'}
        </Tile>
      </div>

      <section className="studio-panel findings" aria-label="exchange">
        <div className="tabs" role="group" aria-label="which side">
          <button type="button" aria-pressed={side === 'answer'} onClick={() => setSide('answer')}>
            Answer
          </button>
          <button type="button" aria-pressed={side === 'request'} onClick={() => setSide('request')}>
            Request
          </button>
          <CopyButton text={text} what={`the ${side}`} />
        </div>
        <pre tabIndex={0} data-testid={`manual-${side}`}>
          <Json text={text} />
        </pre>
      </section>

      <section className="studio-panel" aria-label="log">
        <div className="studio-panel-head">
          <h2>Everything recorded</h2>
        </div>
        <Log entries={report.observations} />
      </section>
    </section>
  );
}
