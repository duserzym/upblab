import type { SamplePage, SampleSearchHit, SampleSession } from './sample-discovery-api';
export type SearchReader = (q: string, cursor?: string, signal?: AbortSignal) => Promise<SamplePage<SampleSearchHit>>;
export interface SearchSnapshot {
  query: string; open: boolean; items: SampleSearchHit[]; index: number;
  loading: boolean; opening: boolean; error: string; notice: string; next: string | null;
}
const empty = (): SearchSnapshot => ({ query: '', open: false, items: [], index: 0, loading: false, opening: false, error: '', notice: '', next: null });
export type SampleDestination = { kind: 'session' | 'mount'; id: string };
export function sampleIsStandard(hit: SampleSearchHit, loadedRows: (hit: SampleSearchHit) => boolean = () => false): boolean {
  return hit.is_standard ?? loadedRows(hit);
}
export function sampleDestination(hit: SampleSearchHit, session?: SampleSession): SampleDestination {
  // Server sorts visible occurrences newest first, including sessions outside the picker page.
  const chosen = session ?? hit.sessions[0];
  if (chosen) return { kind: 'session', id: chosen.id };
  if (hit.mounts[0]) return { kind: 'mount', id: hit.mounts[0].id };
  throw new Error('This sample has no visible session or mount to open.');
}
export function editable(target: EventTarget | null): boolean {
  return target instanceof Element && !!target.closest('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"]');
}
export function searchShortcut(event: Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'altKey' | 'defaultPrevented'>, inEditable: boolean): boolean {
  if (event.defaultPrevented || event.altKey) return false;
  return (event.metaKey || event.ctrlKey) ? event.key.toLowerCase() === 'f' : event.key === '/' && !inEditable;
}
export function matchParts(name: string, query: string): { text: string; match: boolean }[] {
  const term = query.trim().toLocaleLowerCase(), lower = name.toLocaleLowerCase();
  if (!term) return [{ text: name, match: false }];
  const parts: { text: string; match: boolean }[] = [];
  let from = 0, at = lower.indexOf(term);
  while (at >= 0) {
    if (at > from) parts.push({ text: name.slice(from, at), match: false });
    parts.push({ text: name.slice(at, at + term.length), match: true });
    from = at + term.length; at = lower.indexOf(term, from);
  }
  if (from < name.length) parts.push({ text: name.slice(from), match: false });
  return parts;
}
/** Join populated display fields without leaving punctuation around missing values. */
export function joinSearchParts(parts: readonly (string | null | undefined)[], separator = ' · '): string {
  return parts.map(part => part?.trim() ?? '').filter(Boolean).join(separator);
}
/** Session preview split so the spot count stays visible when a long name is cut. */
export function sessionPreviewParts(session: Partial<SampleSession>): { head: string; spots?: string } {
  const head = joinSearchParts([session.date?.trim().slice(0, 10) || 'Undated', session.name]);
  const n = session.spot_count;
  return n == null ? { head } : { head, spots: `${n} ${n === 1 ? 'spot' : 'spots'}` };
}
export function sessionPreview(session: Partial<SampleSession>): string {
  const { head, spots } = sessionPreviewParts(session);
  return joinSearchParts([head, spots]);
}
export class SampleSearchState {
  value = empty();
  private timer?: ReturnType<typeof setTimeout>;
  private controller?: AbortController;
  private generation = 0;
  constructor(private read: SearchReader, private openHit: (hit: SampleSearchHit, destination: SampleDestination) => Promise<void>, private changed: (value: SearchSnapshot) => void) {}
  private publish() { this.changed({ ...this.value }); }
  focus() { this.value.open = true; this.publish(); }
  query(query: string) {
    this.cancel();
    this.value = { ...empty(), query, open: true, loading: !!query.trim() };
    this.publish();
    if (query.trim()) this.timer = setTimeout(() => { void this.load(false); }, 150);
  }
  private cancel() { clearTimeout(this.timer); this.controller?.abort(); this.generation++; }
  close() { this.cancel(); this.value = empty(); this.publish(); }
  dispose() { this.cancel(); }
  async loadMore() { if (this.value.next && !this.value.loading) await this.load(true); }
  private async load(more: boolean) {
    const gen = this.generation, controller = new AbortController(); this.controller = controller;
    const query = this.value.query, cursor = more ? this.value.next ?? undefined : undefined;
    this.value.loading = true; this.value.error = ''; this.publish();
    try {
      const page = await this.read(query, cursor, controller.signal);
      if (gen !== this.generation || controller.signal.aborted) return;
      this.value.items = more ? [...new Map([...this.value.items, ...page.items].map(hit => [hit.id, hit])).values()] : page.items;
      this.value.next = page.next; this.value.notice = page.notice;
    } catch (error) {
      if (gen !== this.generation || controller.signal.aborted) return;
      this.value.error = String(error);
    } finally {
      if (gen === this.generation) { this.value.loading = false; this.publish(); }
    }
  }
  async choose(hit = this.value.items[this.value.index], session?: SampleSession) {
    if (!hit || this.value.opening) return;
    const gen = this.generation;
    this.value.opening = true; this.value.error = ''; this.publish();
    try { await this.openHit(hit, sampleDestination(hit, session)); if (gen === this.generation) this.close(); }
    catch (error) { if (gen === this.generation) { this.value.error = String(error); this.value.opening = false; this.publish(); } }
  }
  key(key: string): boolean {
    if (!this.value.open) return false;
    if (key === 'Escape') this.close();
    else if (key === 'Enter') { if (!this.value.loading) void this.choose(); }
    else if (key === 'ArrowDown' || key === 'ArrowUp') {
      const n = this.value.items.length;
      this.value.index = n ? (this.value.index + (key === 'ArrowDown' ? 1 : -1) + n) % n : 0;
      this.publish();
    } else return false;
    return true;
  }
}
