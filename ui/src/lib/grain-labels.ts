import type { ReviewSpot } from './review-data';

/** Shared Review/Compile legend fallback. IDs remain identities, never names. */
export function grainDisplayLabel(row: Pick<ReviewSpot,'mountLabel'|'grainLabel'>): string {
  const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const name=(value:string|null|undefined,fallback:string)=>value&&!uuid.test(value)?value:fallback;
  return `${name(row.mountLabel,'mount not loaded')} / ${name(row.grainLabel,'grain not loaded')}`;
}
