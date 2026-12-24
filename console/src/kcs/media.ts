/**
 * The media-projection assertions — KCS §7 open question 1's escape hatch, fifth chapter.
 *
 * KMI §4.3 requires every NLE projection to ship an asset-id ↔ resolved-path media map
 * (`scenarios/e2e-media-transform.md`, delta **I**), and KCS §5's media group has no predicate that
 * reads one. This console wrote `media_map_complete` for it and listed it as §5 vocabulary, which
 * koine recorded as finding **DR-10**: a name koine holds nowhere, in a list that claims to be
 * koine's. It is declared here instead, under the rules `./extensions.ts` states. If §5 adopts the
 * name, `assertions.ts` gains it and this chapter goes.
 */
import type { Evaluator } from './assertions.ts';
import { supportFor } from './verdict.ts';

/** The extension vocabulary, by the KMI clause and the koine delta each one discharges. */
export const MEDIA_ASSERTIONS: Record<string, string> = {
  media_map_complete:
    'KMI §4.3 — every asset an NLE projection references resolves to a path in the media map it ' +
    'ships (e2e-media-transform, delta I)',
};

/** Every media extension this build declares, in declaration order. */
export const MEDIA_NAMES: readonly string[] = Object.keys(MEDIA_ASSERTIONS);

export const MEDIA_EVALUATORS: Record<string, Evaluator> = {
  /** A map that is absent, empty, or missing one path fails: the editor would open offline media. */
  media_map_complete(args, context) {
    const [id] = args;
    const seen = context.log.assetsSeen().filter((sighting) => sighting.value.id === id);
    if (seen.length === 0) {
      return {
        ok: false,
        detail: `no asset matching ${typeof id === 'string' ? id : JSON.stringify(id)} was observed`,
        support: context.log.entries().slice(),
      };
    }
    const incomplete = seen.flatMap((sighting) => {
      const mediaMap = sighting.value.media_map;
      if (mediaMap === undefined || mediaMap.length === 0) {
        return [{ sighting, reason: 'has no media_map' }];
      }
      return mediaMap
        .filter(
          (entry) =>
            typeof entry.asset !== 'string' ||
            entry.asset.length === 0 ||
            typeof entry.path !== 'string' ||
            entry.path.length === 0,
        )
        .map((entry) => ({ sighting, reason: `${String(entry.asset)} has no path` }));
    });
    return {
      ok: incomplete.length === 0,
      detail:
        incomplete.length === 0
          ? `${String(id)} media_map resolves every projected asset to a path`
          : `${String(id)} media_map is incomplete: ${incomplete.map((item) => item.reason).join(', ')}`,
      support: supportFor(incomplete.length === 0 ? seen : incomplete.map((item) => item.sighting)),
    };
  },
};
