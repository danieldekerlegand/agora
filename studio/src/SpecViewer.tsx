/**
 * The spec viewer — pick a participant, read what it says it is.
 *
 * The graph says who is on the fabric and the health panel says whether each far end answers.
 * This says what they *claim*: the koine contracts each participant advertises, cited to the
 * line of its own document that advertises them, and the documents themselves verbatim.
 *
 * Everything on screen came out of `specs.ts`, which read it out of the participant's own
 * AgentCard and KCB manifest. Nothing is fetched here (Studio opens no transport), nothing is
 * inferred, and no contract is defined — a contract Studio has never heard of still renders,
 * because what is rendered is the participant's claim rather than Studio's checklist.
 *
 * Beside every claim sits what `@agora/schemas` made of it (`checks.ts`) — valid, invalid with
 * the checker's own reason, or unjudged where no rule exists to apply. A claim and its ruling
 * are never separated: a document shown without one reads as vouched for, and the difference
 * between a participant SAYING it speaks KCB and its document VALIDATING as KCB is the whole
 * reason this panel is worth reading.
 *
 * The one control on it is the participant picker, and it is a view control: it changes which
 * claim is on screen and touches nothing on the fabric. There is no button on a contract and
 * none on a document, for the same reason there is none on a node (ADR-0001 decisions 3 and
 * 7) — a spec is something to read, and reading it is the whole of what Studio does here.
 *
 * A participant nobody handed a document for advertises nothing, and the panel says exactly
 * that: the empty spec view, the same honest blank as an unconfigured stage.
 */
import { useMemo, useState } from 'react';

import { CopyButton } from './CopyButton.tsx';
import { Name } from './Identity.tsx';
import { Json } from './Json.tsx';

import { labelOf } from './backbone.ts';
import { counted } from './format.ts';
import { checkView, type ArtifactCheck, type ContractCheck } from './checks.ts';
import {
  advertisementOf,
  isEmptyView,
  specViewOf,
  type SpecAdvertisement,
  type SpecArtifact,
  type SpecView,
} from './specs.ts';
import type { Topology } from './topology.ts';

/** What each contract is for. Its initials alone say nothing to a newcomer. */
const CONTRACTS: Record<SpecAdvertisement['spec'], string> = {
  kinp: 'Identity and names',
  kgp: 'Knowledge exchange',
  kcb: 'Capability bus',
  kmi: 'Media interchange',
  kcs: 'Conformance scenarios',
  kft: 'Fine-tuning',
};

export interface SpecViewerProps {
  /** The fabric to pick a participant from — the same graph everything else on the stage draws. */
  topology: Topology;
  /**
   * The AgentCards the host read at the participants' own well-known addresses, by identity.
   * A prop like every other document seam: Studio dials nobody, so a host that reads cards
   * hands them in, and one that reads none shows whatever discovery indexed and no more.
   */
  cards?: Readonly<Record<string, unknown>>;
  /** Which participant to show. Without one, whichever was picked here, else the first. */
  selected?: string | null;
  /** Told of a pick made here, so the rest of the page can follow. */
  onSelect?: (identity: string) => void;
}

export function SpecViewer({ topology, cards = {}, selected, onSelect }: SpecViewerProps) {
  const [picked, setPicked] = useState<string | null>(null);

  const { nodes } = topology;
  const views = useMemo(
    () =>
      nodes.map((node) => {
        const view = specViewOf(advertisementOf(node, cards[node.identity]));
        const { artifacts, contracts } = checkView(view);
        const invalid = [...artifacts, ...contracts].some(({ verdict }) => verdict === 'invalid');
        return { node, view, invalid };
      }),
    [nodes, cards],
  );
  // A participant that has left the graph falls back to the first one rather than blanking the
  // panel: the selection is a view's preference, and it has no standing to outlive its subject.
  const chosen = views.find(({ node }) => node.identity === (selected ?? picked)) ?? views[0];

  return (
    <section className="studio-panel studio-specs" id="studio-participants" aria-label="spec viewer">
      <div className="studio-panel-head">
        <h2>What each participant says it is</h2>
      </div>
      {chosen === undefined ? (
        <p className="studio-none">no participant to read</p>
      ) : views.every(({ view }) => isEmptyView(view)) ? (
        <NoDocuments title="No documents yet">
          Nothing your participants publish has reached Studio.
        </NoDocuments>
      ) : (
        <div className="studio-spec-columns">
          <ul className="studio-spec-list" aria-label="whose documents">
            {views.map(({ node, view, invalid }) => (
              <li key={node.identity}>
                <button
                  type="button"
                  aria-pressed={node === chosen.node}
                  onClick={() => {
                    setPicked(node.identity);
                    onSelect?.(node.identity);
                  }}
                >
                  <Name>{labelOf(node)}</Name>{' '}
                  {invalid ? (
                    <span className="verdict invalid">invalid</span>
                  ) : (
                    <span className="studio-second">
                      {view.artifacts.length > 0
                        ? counted(view.artifacts.length, 'document')
                        : 'none read'}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
          <SpecPanel
            key={chosen.node.identity}
            name={labelOf(chosen.node)}
            view={chosen.view}
          />
        </div>
      )}
    </section>
  );
}

/** Nothing to read, and where something would come from. */
function NoDocuments({ title, children }: { title: string; children: string }) {
  return (
    <div className="studio-no-documents">
      <h3>{title}</h3>
      <p>
        {children} Studio reads documents from three places: the discovery registry, the{' '}
        <code>cards</code> in your config, and the <code>cards</code> given to it by the page it is on.
      </p>
    </div>
  );
}

/**
 * What one participant advertises: the contracts it names, the documents it named them in, and
 * what `@agora/schemas` made of each. The claim and the ruling on it are never shown apart —
 * a document printed without its verdict reads as vouched for, and Studio vouches for nothing.
 */
function SpecPanel({ name, view }: { name: string; view: SpecView }) {
  if (isEmptyView(view)) {
    return (
      <NoDocuments title={`No documents from ${name}`}>
        Discovery holds no manifest for it, and no agent card of its own was read.
      </NoDocuments>
    );
  }

  const checked = checkView(view);
  const contractChecks = new Map(checked.contracts.map((check) => [check.spec, check]));
  const artifactChecks = new Map(
    checked.artifacts.map((check) => [`${check.source}:${check.at}`, check]),
  );

  return (
    <>
      <section>
        <h3>Documents it publishes</h3>
        <ul aria-label="advertised documents">
          {view.artifacts.map((artifact, at) => (
            <li key={`${artifact.source}:${artifact.at}`} className="studio-artifact">
              <ArtifactRow
                artifact={artifact}
                open={at === 0}
                check={artifactChecks.get(`${artifact.source}:${artifact.at}`)}
              />
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h3>Contracts it names</h3>
        {view.contracts.length === 0 ? (
          <p className="studio-none">its documents name no contract</p>
        ) : (
          <ul aria-label="koine contracts">
            {view.contracts.map((contract) => (
              <li key={contract.spec} className="studio-contract">
                <ContractRow contract={contract} check={contractChecks.get(contract.spec)} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

/**
 * One contract: which it is, the version the participant declared, the version this build
 * pins, where the claim was read — and what checking one against the other concluded.
 *
 * The two versions sit side by side rather than being reconciled — a participant on a spec
 * this build does not speak is a real and ordinary state of a fabric, and where `@agora/schemas`
 * states no rule to settle it the verdict says `unjudged` and leaves the judging to the reader.
 * A contract advertised without a version (usually KMI) shows the blank it actually has.
 */
function ContractRow({ contract, check }: { contract: SpecAdvertisement; check: ContractCheck | undefined }) {
  const { spec, declared, pinned, evidence } = contract;
  return (
    <>
      <span className="studio-spec-line">
        <span className="spec">{spec}</span>
        <span className="studio-contract-name">{CONTRACTS[spec]}</span>
        <Verdict check={check} />
      </span>
      <p className="studio-versions">
        {declared ? `It says version ${declared}. ` : 'It does not say which version. '}
        {pinned ? `This build speaks ${pinned}.` : 'This build speaks no version of it.'}
      </p>
      <Reasons check={check} />
      <Details check={check} at={evidence} />
    </>
  );
}

/**
 * One document, as the participant published it — and whether it validates.
 *
 * Rendered with `JSON.stringify`, not canonicalised: key order is the author's, and a viewer
 * that re-sorted a document would be showing its own rendering of the bytes rather than the
 * bytes. `served` versus `indexed` stays on the row because the provider is authoritative and
 * the index is a cache (KCB §3) — when the two differ, that is the finding.
 *
 * The verdict rides above the document rather than replacing it: a reader who does not believe
 * the ruling has the bytes it was reached from, right there, to check it against.
 */
function ArtifactRow({
  artifact,
  check,
  open,
}: {
  artifact: SpecArtifact;
  check: ArtifactCheck | undefined;
  /** Whether the document is shown before anyone asks. */
  open: boolean;
}) {
  const text = show(artifact.document);
  return (
    <>
      <span className="studio-spec-line">
        <span className="kind">{KINDS[artifact.kind]}</span>
        <span className="studio-second">
          {artifact.source === 'served' ? 'from the participant itself' : 'from discovery, or your config'}
        </span>
        <Verdict check={check} />
      </span>
      <Reasons check={check} />
      <details className="studio-document" open={open}>
        <summary>
          <span className="studio-when-closed">Show the document</span>
          <span className="studio-when-open">Hide the document</span>
        </summary>
        <div className="studio-code">
          <CopyButton text={text} what={`the ${KINDS[artifact.kind].toLowerCase()}`} />
          <pre className="document" tabIndex={0}>
            <Json text={text} />
          </pre>
        </div>
      </details>
      <Details check={check} at={[artifact.at]} />
    </>
  );
}

const KINDS: Record<SpecArtifact['kind'], string> = {
  'agent-card': 'Agent card',
  'kcb-manifest': 'Capability manifest',
};

/**
 * What the schemas package concluded, and why.
 *
 * The reason is shown whenever there is one — an `invalid` without it is an accusation, and an
 * `unjudged` without it looks like an omission rather than the honest blank it is. The checker
 * that ruled is named too, because the rule lives in `@agora/schemas` and a reader is entitled
 * to go read the rule rather than take this panel's word for it.
 */
function Reasons({ check }: { check: Check | undefined }) {
  // With no version stated there is nothing to add to the line above it.
  if (!check || (check.verdict === 'unjudged' && !('declared' in check))) return null;
  return check.reasons.length > 0 ? <p className="reason">{check.reasons.join('; ')}</p> : null;
}

/** Where it was read and which rule was applied, for whoever wants to check the check. */
function Details({ check, at }: { check: Check | undefined; at: readonly string[] }) {
  return (
    <details className="studio-details">
      <summary>How this was checked</summary>
      <p className="checker">
        {check?.by ? `By ${check.by}, in @agora/schemas.` : 'No rule covers it.'} Read from:
      </p>
      {at.map((path) => (
        <p key={path} className="evidence">
          {path}
        </p>
      ))}
    </details>
  );
}

function Verdict({ check }: { check: Check | undefined }) {
  if (!check) return null;
  const { verdict } = check;
  return (
    <span className={`verdict ${verdict}`}>{verdict === 'unjudged' ? 'not checked' : verdict}</span>
  );
}

type Check = ContractCheck | ArtifactCheck;

/** A document as text. Anything JSON cannot carry is shown as what it is, not as an empty box. */
function show(document: unknown): string {
  try {
    return JSON.stringify(document, null, 2) ?? String(document);
  } catch {
    return String(document);
  }
}
