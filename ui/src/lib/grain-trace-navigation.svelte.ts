import type { ReviewSpot } from './review-data';
import type { SourceOut } from './tims-api';
import { identity } from './identity.svelte';
import { oversight } from './oversight.svelte';
export type TraceLocation = { method: 'tims'; fractionId: string; sampleId: string; runKey?: string }
  | { method: 'la'; spot: ReviewSpot }
  | { method: 'image'; source: SourceOut; project: string; spot?: ReviewSpot };
export const traceOwner = () => JSON.stringify([identity.target?.server, identity.account?.id, identity.revision, oversight.viewAs?.username]);
class TraceNavigation {
  request = $state<{ location: TraceLocation; sequence: number; owner: string } | null>(null);
  entries = $state<{ location: TraceLocation; owner: string }[]>([]);
  private sequence = 0;
  get canBack() { return this.entries.some(entry => entry.owner === traceOwner()); }
  go(location: TraceLocation, from?: TraceLocation) {
    const owner = traceOwner();
    this.entries = this.entries.filter(entry => entry.owner === owner);
    if (from) this.entries = [...this.entries, { location: from, owner }].slice(-30);
    this.request = { location, sequence: ++this.sequence, owner };
  }
  back() {
    const owner = traceOwner(), entries = this.entries.filter(entry => entry.owner === owner);
    const last = entries.pop(); this.entries = entries;
    if (last) this.request = { location: last.location, sequence: ++this.sequence, owner };
  }
  acknowledge(sequence: number) { if (this.request?.sequence === sequence) this.request = null; }
  clear() { this.request = null; this.entries = []; }
}
export const traceNavigation = new TraceNavigation();
