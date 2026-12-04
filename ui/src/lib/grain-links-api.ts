import { resultPage } from './review-results-api';
import type { FractionOut, SourceOut } from './tims-api';
import { sourceGrain, linkGrain, type LooseRef, type ColourMode } from './grain-colour';
import type { ReviewSpot } from './review-data';
export interface GrainLinks { fractions: FractionOut[]; loose: LooseRef[]; fractionNext: string | null; looseNext: string | null; notes: string[] }
/** Trace already has registered fraction sources and a grain-specific page.
 * Only loose sources need the sample lookup to find a later registered mount. */
export function needsSampleGrainLinks(mode: ColourMode, tracing: boolean, sources: readonly SourceOut[]): boolean {
  return mode === 'grain' || tracing && sources.some(source => !source.retired_at && !!source.loose_grain_id);
}
/** Two independently paged lists; never a request for each analysis or fraction. */
export async function sampleGrainLinks(sample: string, previous?: GrainLinks, registry?: {items: FractionOut[]; next: string | null}): Promise<GrainLinks> {
  const next: GrainLinks = previous ? {...previous, notes: []} : {fractions:[],loose:[],fractionNext:null,looseNext:null,notes:[]};
  async function fractions(){
    // By-sample Review already owns the independently paged fraction registry.
    if(registry){next.fractions=registry.items;next.fractionNext=registry.next;return;}
    if(previous&&!previous.fractionNext)return;
    try {const p=await resultPage<FractionOut>('/v1/fractions',{sample},previous?.fractionNext??undefined);next.fractions=[...next.fractions,...p.items];next.fractionNext=p.next;}
    catch(e){next.notes.push(`Fraction grain links unavailable: ${String(e)}`);}
  }
  async function loose(){
    if(previous&&!previous.looseNext)return;
    try {const p=await resultPage<LooseRef>(`/v1/samples/${encodeURIComponent(sample)}/loose-grains`,{},previous?.looseNext??undefined);next.loose=[...next.loose,...p.items];next.looseNext=p.next;}
    catch(e){next.notes.push(`Loose grain links unavailable: ${String(e)}`);}
  }
  await Promise.all([fractions(),loose()]);
  return next;
}
export function grainLinkIndex(links: readonly GrainLinks[], rows: readonly ReviewSpot[]) {
  const spots=new Map(rows.flatMap(r=>r.spotId?[[r.spotId,r] as const]:[]));
  const loose=new Map(links.flatMap(p=>p.loose.map(r=>[r.id,r] as const)));
  return new Map(links.flatMap(p=>p.fractions.map(f=>[f.id,sourceGrain(f.sources,spots,loose)] as const)));
}
export function linkedRows(rows: readonly ReviewSpot[], fraction: string | undefined, index: ReturnType<typeof grainLinkIndex>): ReviewSpot[] {
  return fraction && index.has(fraction) ? rows.map(r=>linkGrain(r,index.get(fraction)??null)) : [...rows];
}
