import type { ParentSample, SamplePage, SampleParent } from './sample-discovery-api';
import { spotGroupKey, type ReviewSpot } from './review-data';
export const parentSampleKey = (sample: ParentSample) => JSON.stringify([sample.id, sample.name]);
export function sampleGroups(items: ParentSample[], filter: string) {
  const q = filter.trim().toLocaleLowerCase();
  const matching = items.filter(s => !q || [s.name, s.material, ...s.reference_material_names].join(' ').toLocaleLowerCase().includes(q));
  return [false, true].map(standard => ({ name: standard ? 'Standards' : 'Unknowns', items: matching.filter(s => s.is_standard === standard) }));
}
/** IDs identify registered samples; server labels identify unregistered/reference rows. */
export function sampleChipKeys(sample: Pick<ParentSample, 'id' | 'name'> & { reference_material_names?: string[] }, rows: ReviewSpot[]): string[] {
  const names = new Set([sample.name, ...(sample.reference_material_names ?? [])]);
  return [...new Set(rows.filter(row => {
    const id = row.values.sample_id;
    if (sample.id && typeof id === 'string' && id) return id === sample.id;
    // Older stored result exports and mount summaries can omit the registered ID.
    return [row.sampleName, row.values.sample_name, row.values.sample_label, row.values.reference_material_name]
      .some(name => typeof name === 'string' && names.has(name));
  }).map(spotGroupKey))];
}
export function addSampleKeys(shown: string[], keys: string[], additive: boolean) { return additive ? [...new Set([...shown, ...keys])] : keys; }
export interface OverviewSnapshot {
  parent: SampleParent | null; items: ParentSample[]; filter: string; loading: boolean; error: string; notice: string;
}
export class SampleOverviewState {
  value: OverviewSnapshot = { parent: null, items: [], filter: '', loading: false, error: '', notice: '' };
  private controller?: AbortController;
  private generation = 0;
  constructor(private read: (parent: SampleParent, cursor?: string, signal?: AbortSignal) => Promise<SamplePage<ParentSample>>, private changed: (value: OverviewSnapshot) => void) {}
  private publish() { this.changed({ ...this.value }); }
  filter(filter: string) { this.value.filter = filter; this.publish(); }
  close() { this.controller?.abort(); this.generation++; this.value = { parent: null, items: [], filter: '', loading: false, error: '', notice: '' }; this.publish(); }
  async open(parent: SampleParent) {
    this.close(); const gen = this.generation;
    const controller = new AbortController(); this.controller = controller;
    this.value = { ...this.value, parent, loading: true }; this.publish();
    const seen = new Set<string>();
    try {
      let cursor: string | undefined;
      do {
        const page = await this.read(parent, cursor, controller.signal);
        if (gen !== this.generation || controller.signal.aborted) return;
        this.value.items = [...new Map([...this.value.items, ...page.items].map(s => [parentSampleKey(s), s])).values()];
        this.value.notice = page.notice; this.publish();
        cursor = page.next ?? undefined;
        if (cursor && seen.has(cursor)) throw new Error('The database repeated a samples cursor.');
        if (cursor) seen.add(cursor);
      } while (cursor);
    } catch (error) { if (gen === this.generation) this.value.error = String(error); }
    finally { if (gen === this.generation) { this.value.loading = false; this.publish(); } }
  }
}
