import type { ReviewSpot } from './review-data';
import type { FractionOut, SourceOut } from './tims-api';

/** Identity links only: names are display text, never join keys. */
export function sourceHasSpot(source: SourceOut, spot: ReviewSpot): boolean {
  if (source.retired_at) return false;
  if (source.mount_id && spot.mountId && source.mount_id !== spot.mountId) return false;
  return !!(source.grain_id && source.grain_id === spot.grainId
    || source.atlas_grain_id && source.atlas_grain_id === spot.values.atlas_grain_id
    || source.spot_id && source.spot_id === spot.spotId
    || source.atlas_spot_id && source.atlas_spot_id === spot.atlasSpotId);
}
export function grainTraceSpots(source: SourceOut, spots: ReviewSpot[]): ReviewSpot[] {
  return [...new Map(spots.filter(spot => sourceHasSpot(source, spot)).map(spot => [spot.key, spot])).values()];
}
export function sourcesShareGrain(a: SourceOut, b: SourceOut): boolean {
  if (a.retired_at || b.retired_at || a.mount_id && b.mount_id && a.mount_id !== b.mount_id) return false;
  return !!(a.grain_id && a.grain_id === b.grain_id
    || a.atlas_grain_id && a.atlas_grain_id === b.atlas_grain_id && !!a.mount_id && a.mount_id === b.mount_id
    || a.spot_id && a.spot_id === b.spot_id
    || a.atlas_spot_id && a.atlas_spot_id === b.atlas_spot_id);
}
export function grainTraceFractions(source: SourceOut, fractions: FractionOut[]): FractionOut[] {
  return fractions.filter(fraction => !fraction.retired_at && fraction.sources.some(other => sourcesShareGrain(source, other)));
}
