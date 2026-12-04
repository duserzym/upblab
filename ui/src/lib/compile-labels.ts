import { resultRead } from './review-results-api';
import type { ReviewSpot } from './review-data';
interface LabelLookup {
  id: string;
  publish: (id: string, label: string) => void;
  report: (message: string) => void;
  current: () => boolean;
}
interface LabelAction {
  queue: LabelLookup[];
  entries: Map<string, LabelLookup>;
  accepting: boolean;
  promise?: Promise<void>;
}
/** One lookup per selected sample or distinct mount, never per analysis.
 * A label action reads at most 20 mounts with at most four reads in flight.
 * The identity layer owns per-account/server ETags and offline cached replies. */
export class CompileLabels {
  private requested = new Set<string>();
  private action: LabelAction | undefined;
  async sample(id: string, known?: string): Promise<string> {
    if (known && known !== id) return known;
    const {body} = await resultRead<{name?: string}>(`/v1/samples/${encodeURIComponent(id)}`);
    return body.name || 'Sample name unavailable';
  }
  missing(rows: readonly ReviewSpot[]) {
    return [...new Set(rows.flatMap(row => row.mountId && !row.mountLabel ? [row.mountId] : []))];
  }
  mounts(rows: readonly ReviewSpot[], publish: LabelLookup['publish'], report: LabelLookup['report'], retry = false, current = () => true): Promise<void> {
    const missing = this.missing(rows);
    const pending = this.action?.accepting ? this.action : undefined;
    const action = pending ?? {queue: [], entries: new Map<string,LabelLookup>(), accepting: true};
    if (!pending && retry) for (const id of missing) this.requested.delete(id);
    // Dataset/link replies can arrive during label reads. Merge new IDs into
    // the SAME bounded action; changes to the published names never start one.
    for (const id of missing) {
      const existing = action.entries.get(id);
      if (existing) {
        if (!existing.current()) Object.assign(existing,{publish,report,current});
      } else if (action.entries.size < 20 && !this.requested.has(id)) {
        const lookup = {id,publish,report,current};
        action.entries.set(id,lookup);action.queue.push(lookup);this.requested.add(id);
      }
    }
    if (pending) return pending.promise!;
    this.action = action;
    action.promise = this.readMounts(action).finally(() => { if (this.action === action) this.action = undefined; });
    return action.promise;
  }
  private async readMounts(action: LabelAction) {
    do {
      await Promise.all(Array.from({length: Math.min(4,action.queue.length)}, async () => {
        for (let lookup = action.queue.shift(); lookup; lookup = action.queue.shift()) {
          const {id} = lookup;
          if (!lookup.current()) { this.requested.delete(id);continue; }
          try {
            const {body} = await resultRead<{label?: string; name?: string}>(`/v1/mounts/${encodeURIComponent(id)}`);
            if (!lookup.current()) { this.requested.delete(id);continue; }
            const label = body.label || body.name;
            if (label) lookup.publish(id,label);
            else lookup.report('A registered mount has no stored name.');
          } catch (error) {
            if (lookup.current()) lookup.report(`Mount names unavailable: ${String(error)}`);
            else this.requested.delete(id);
          }
        }
      }));
      // A reply effect may have queued another ID while the last worker ended.
    } while (action.queue.length);
    action.accepting = false;
  }
}

/** Shared Review/Compile legend fallback. IDs remain identities, never names. */
export function grainDisplayLabel(row: Pick<ReviewSpot,'mountLabel'|'grainLabel'>): string {
  const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const name=(value:string|null|undefined,fallback:string)=>value&&!uuid.test(value)?value:fallback;
  return `${name(row.mountLabel,'mount not loaded')} / ${name(row.grainLabel,'grain not loaded')}`;
}
