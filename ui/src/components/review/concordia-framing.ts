import { referenceBand } from '../../lib/chart-colors';
import { envelopeForX } from '../../lib/concordia-envelope';
import type { ConcordiaMode } from '../../lib/concordia';
import type { Mark } from './plot-data';
import { markBounds } from './plot-bounds';
import type { Bounds } from './plot-viewport';

/** Flags describe stored interpretations; never infer analytical outliers from coordinates. */
export function mainClusterBounds(marks: Mark[], mode: ConcordiaMode, band: boolean): Bounds | null {
  const main = marks.filter(m => m.spot.values.outlier !== true && m.spot.values.is_outlier !== true && !m.spot.flags.some(flag=>flag.trim().toLowerCase()==='outlier'));
  if (!main.length) return null;
  const bounds = markBounds(main, [], false, false, undefined, true);
  if (!band) return bounds;
  // Show the reference envelope as a stripe. Its vertical thickness sets the
  // minimum horizontal span through the local reference-curve slope.
  const envelope = envelopeForX(mode, bounds.x);
  if (!envelope) return bounds;
  const first = envelope.curve[0], last = envelope.curve.at(-1)!;
  const slope = Math.abs((last[1] - first[1]) / (last[0] - first[0]));
  const thickness = Math.max(...envelope.upper.map((p,i)=>Math.abs(p[1]-envelope.lower[i][1])));
  const span = Math.max(bounds.x[1]-bounds.x[0], slope > 0 ? thickness * 4 / slope : 0);
  const centre = (bounds.x[0]+bounds.x[1])/2;
  const expanded = envelopeForX(mode, [Math.max(Number.EPSILON,centre-span/2),centre+span/2]);
  return expanded ? markBounds(main, [{...expanded,color:referenceBand}], false, false, undefined, true) : bounds;
}
