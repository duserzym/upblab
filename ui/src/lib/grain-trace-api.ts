import { tims, type SourceOut, type ListPage, type FractionOut } from './tims-api';
/** One registered-link page. The caller explicitly requests further pages. */
export function grainTraceRegistryPage(source: SourceOut): Promise<ListPage<FractionOut> | null> {
  if (source.retired_at) return Promise.resolve(null);
  if (source.grain_id) return tims.grainFractions(source.grain_id);
  if (source.atlas_grain_id) return tims.grainFractions(source.atlas_grain_id,true);
  if (source.spot_id) return tims.spotFractions(source.spot_id);
  if (source.atlas_spot_id) return tims.spotFractions(source.atlas_spot_id,true);
  return Promise.resolve(null);
}
