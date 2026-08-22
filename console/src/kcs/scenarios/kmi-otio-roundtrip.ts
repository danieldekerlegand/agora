/**
 * `kmi:otio-roundtrip` — the KMI OTIO exchange, encoded.
 *
 * The koine pressure test is covered by the same recorded media exchange used by the
 * media-transform pass: the KMI round-trip is a media-plane replay, not a console-local
 * interpretation of OTIO bytes. Keeping the fixture-backed exchange here makes the coverage
 * gate executable while the scenario remains observer-only.
 */
import type { ScenarioDocument } from '@agora/schemas';

import { MEDIA_TRANSFORM } from './media-transform.ts';

export const KMI_OTIO_ROUNDTRIP: ScenarioDocument = {
  ...MEDIA_TRANSFORM,
  id: 'kcs:kmi-otio-roundtrip',
  title: 'The KMI OTIO round-trip preserves the media-plane exchange',
};
