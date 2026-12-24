/**
 * The suite replays the same way twice — three times, actually, and byte for byte.
 *
 * A conformance report is only evidence if re-running it produces the same evidence. KCS
 * §4.4 asks for a **content-addressable** report, and §7 Q2 flags the risk directly: a
 * scenario that recorded anything non-deterministic (generated text, a wall clock, a
 * randomly-minted request id) mints a fresh address on every run, and an archive of such
 * reports is a pile of unrelated documents rather than a history of one check. The gate for
 * that cannot be "we were careful" — it has to be a comparison of the bytes.
 *
 * So three consecutive passes over all thirteen encodings, in one process, on one machine:
 *
 * 1. **No network, enforced at the process boundary.** `replay.ts` already hands the runner
 *    a throwing `fetch`, which proves the runner does not dial. It does not prove that
 *    nothing else in the path does — the registry, a fixture loader, a transport that
 *    reaches for the platform global. Here the globals themselves are trapped for the
 *    duration, so any dial at all is a failure with a stack, not a mystery hang in CI.
 * 2. **Byte-identical reports.** The full report, canonicalised, compared across passes.
 *    Not a summary of it, not the verdict, not the assertion ids — the whole document,
 *    including the observation log and every step's output, because the parts a summary
 *    drops are exactly where non-determinism hides.
 * 3. **A stable address.** The same evidence hashes to the same `sha256-…`, so two runs of
 *    the same document dedup in an archive and an id that MOVED is itself the finding.
 *
 * And one guard against the whole thing being vacuous: a mutated replay has to produce
 * DIFFERENT bytes. A comparison that would hold no matter what happened is not a check.
 */
import { canonicalJson, type Json } from '@agora/schemas';
import { describe, expect, it } from 'vitest';

import { archiveReport, reportId, verifyArchive } from '../archive.ts';
import type { ConformanceReport } from '../outcome.ts';
import { KOINE_SCENARIOS } from './index.ts';
import { LOAD_BEARING } from './invariants.ts';
import { REPLAY_NOW, replay } from './replay.ts';

/** Three consecutive runs — the bar the story states. */
const PASSES = 3;

/**
 * The report as bytes.
 *
 * `JSON.parse(JSON.stringify(…))` first because the report carries `undefined`-valued
 * optional fields that are not JSON; `canonicalJson` after, so key order is the document's
 * canonical one rather than whatever order the runner happened to assign — the same
 * discipline `serializeArchive` uses, for the same reason.
 */
function bytesOf(report: ConformanceReport): string {
  return canonicalJson(JSON.parse(JSON.stringify(report)) as Json);
}

/** Where two runs first diverge, with a window either side — a diff a reader can act on. */
function firstDifference(a: string, b: string): string {
  const limit = Math.min(a.length, b.length);
  let index = 0;
  while (index < limit && a[index] === b[index]) index += 1;
  const from = Math.max(0, index - 60);
  return (
    `at byte ${index} of ${a.length}/${b.length}\n` +
    `  run 1: …${a.slice(from, index + 60)}…\n` +
    `  run n: …${b.slice(from, index + 60)}…`
  );
}

/**
 * Run something with every network global trapped.
 *
 * The traps throw rather than record-and-continue: a replay that reached one has already
 * lost the property, and letting it proceed would turn a clear failure into a flaky one that
 * depends on whether the far end answered.
 */
async function withNoNetwork<T>(body: () => Promise<T>): Promise<T> {
  const global = globalThis as Record<string, unknown>;
  const saved = { fetch: global['fetch'], XMLHttpRequest: global['XMLHttpRequest'] };
  const dial = (what: string) => (): never => {
    throw new Error(`a replayed scenario dialled the network via ${what} — its peers are stand-ins`);
  };
  global['fetch'] = dial('fetch');
  global['XMLHttpRequest'] = class {
    constructor() {
      dial('XMLHttpRequest')();
    }
  };
  try {
    return await body();
  } finally {
    global['fetch'] = saved.fetch;
    global['XMLHttpRequest'] = saved.XMLHttpRequest;
  }
}

describe('the encoded suite replays deterministically', () => {
  it(`is byte-identical across ${PASSES} consecutive runs, with no network`, async () => {
    const passes = await withNoNetwork(async () => {
      const collected: { bytes: Record<string, string>; address: Record<string, string> }[] = [];
      for (let pass = 0; pass < PASSES; pass += 1) {
        const bytes: Record<string, string> = {};
        const address: Record<string, string> = {};
        for (const entry of KOINE_SCENARIOS) {
          const report = await replay(entry.scenario);
          expect(
            report.green,
            `${entry.scenario.id} replayed RED on pass ${pass + 1} — determinism over a red ` +
              `run proves only that it fails the same way`,
          ).toBe(true);
          bytes[entry.scenario.id] = bytesOf(report);
          address[entry.scenario.id] = await reportId(report);
        }
        collected.push({ bytes, address });
      }
      return collected;
    });

    const [first, ...rest] = passes;
    expect(first).toBeDefined();
    for (const entry of KOINE_SCENARIOS) {
      const id = entry.scenario.id;
      const baseline = first?.bytes[id] ?? '';
      // Not vacuous: a report that serialised to nothing would compare equal to itself
      // forever. These run to tens of kilobytes.
      expect(baseline.length, `${id} serialised to nothing`).toBeGreaterThan(1_000);
      rest.forEach((pass, index) => {
        const bytes = pass.bytes[id] ?? '';
        expect(
          bytes === baseline,
          `${id} differed between run 1 and run ${index + 2} — the encoding recorded ` +
            `something non-deterministic (KCS §7 Q2), so its report is not archivable:\n` +
            firstDifference(baseline, bytes),
        ).toBe(true);
        expect(pass.address[id], `${id}'s content address moved between runs`).toBe(
          first?.address[id],
        );
      });
    }
  });

  it('mints one archivable, self-verifying address per scenario', async () => {
    // The address is what an archive is keyed by, so it has to distinguish the thirteen as well
    // as survive a re-run — an id shared by two scenarios would silently collapse them.
    const archives = await Promise.all(
      KOINE_SCENARIOS.map(async (entry) => await archiveReport(await replay(entry.scenario), {
        now: () => REPLAY_NOW,
      })),
    );
    for (const archive of archives) {
      expect(await verifyArchive(archive), `${archive.scenario}'s archive does not verify`).toBe(
        true,
      );
      expect(archive.report_id).toMatch(/^sha256-[0-9a-f]{64}$/);
      // Stood in for, and the envelope says so — a green run that was not all real.
      expect(archive.stubbed).toBe(true);
    }
    expect(new Set(archives.map((archive) => archive.report_id)).size).toBe(
      KOINE_SCENARIOS.length,
    );
  });

  it('is not vacuous — a mutated replay produces different bytes and a different address', async () => {
    // If the comparison above could not tell two runs apart, it would hold on a suite that
    // had stopped observing anything. Each load-bearing mutation is a known difference: the
    // bytes must move, and so must the address the archive is keyed by.
    for (const entry of LOAD_BEARING) {
      const clean = await replay(entry.scenario);
      const injured = await replay(entry.scenario, {
        [entry.mutation.fixture]: entry.mutation.injure,
      });
      expect(
        bytesOf(injured) === bytesOf(clean),
        `${entry.scenario.id}: the mutated run serialised IDENTICALLY to the clean one — the ` +
          `byte comparison is not observing the report`,
      ).toBe(false);
      expect(await reportId(injured)).not.toBe(await reportId(clean));
    }
  });
});
