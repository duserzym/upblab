import type { CommonPbMarker } from '../../lib/common-pb';
import type { Bounds } from './plot-viewport';
/** Include the stored anchor and full stored 2σ bar with padding. */
export function frameCommonPb(bounds:Bounds,markers:CommonPbMarker[]):Bounds {
  if(!markers.length)return bounds;
  const lo=Math.min(bounds.y[0],...markers.map(m=>m.value-(m.twoSigma??0)));
  const hi=Math.max(bounds.y[1],...markers.map(m=>m.value+(m.twoSigma??0)));
  const dx=Math.max(bounds.x[1]-Math.min(0,bounds.x[0]),1e-6)*.025;
  const dy=Math.max(hi-lo,1e-6)*.025;
  return {x:[Math.min(bounds.x[0],-dx),Math.max(bounds.x[1],dx)],y:[lo-dy,hi+dy]};
}
