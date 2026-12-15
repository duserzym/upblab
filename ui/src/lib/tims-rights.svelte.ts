import { connectivity } from './connectivity.svelte';
import { identity } from './identity.svelte';
import { oversight, READ_ONLY_REASON, WriteError } from './oversight.svelte';
import { firstPage } from './tims-api';
import { outbox } from './outbox.svelte';
import { labCanEdit, labRightsFeed, type LabRight } from './tims-labs';
export type { LabRight } from './tims-labs';
export class TimsRights {
  labs = $state<LabRight[]>([]);
  error = $state('');
  private source = $state('');
  private generation = 0;
  private answerRevision = 0;
  private freshSource = '';
  private latestFirstPage = 0;
  private checkedAt: number | null = null;
  private pending: { source: string; promise: Promise<void> } | null = null;
  private refused = $state<Record<string, string>>({});
  private current() { return JSON.stringify([identity.target?.server, identity.account?.id ?? identity.account?.username, identity.revision]); }
  load({ force = false } = {}): Promise<void> {
    const source = this.current();
    if (!force && this.pending?.source === source) return this.pending.promise;
    if (!force && source === this.source && this.checkedAt !== null && Date.now() - this.checkedAt < 60_000) return Promise.resolve();
    const promise = this.readLabs(source);
    this.pending = { source, promise };
    void promise.finally(() => { if (this.pending?.promise === promise) this.pending = null; });
    return promise;
  }
  private async readLabs(source: string) {
    const gen = ++this.generation, answer = this.answerRevision;
    if (source !== this.source) { this.labs = []; this.refused = {}; this.checkedAt = null; }
    this.source = source; this.error = '';
    try {
      const page = await firstPage<LabRight>('/v1/labs');
      if (source === this.current() && gen === this.generation && answer === this.answerRevision && !page.offlineCopy && (!page.cached || this.freshSource !== source)) {
        this.rememberLabs(page.items, true);
        if (!page.cached) this.freshSource = source;
      }
    } catch (error) { if (source === this.current() && gen === this.generation && answer === this.answerRevision) { this.labs = []; this.error = String(error); } }
    finally { if (source === this.current() && gen === this.generation) this.checkedAt = Date.now(); }
  }
  refreshAfterForbidden(refresh = true) {
    // Ignore rights replies already in flight when access was refused.
    this.latestFirstPage = labRightsFeed.sequence + 1;
    this.checkedAt = null; this.generation++; this.answerRevision++;
    this.labs = []; this.freshSource = this.current();
    // A refused labs read invalidates access without recursively reading labs.
    if (!refresh) { this.pending = null; this.error = 'Server returned 403: Lab access was refused.'; return Promise.resolve(); }
    return this.load({ force: true });
  }
  /** A fresh first page replaces rights, so omitted/revoked labs cannot survive. */
  rememberLabs(labs: LabRight[], replace = false, sequence?: number) {
    if (sequence !== undefined) {
      if (sequence < this.latestFirstPage) return;
      if (replace) { this.latestFirstPage = sequence; this.checkedAt = Date.now(); }
      this.freshSource = this.current();
    }
    if (this.source !== this.current()) { this.labs = []; this.refused = {}; }
    this.source = this.current(); this.error = ''; this.answerRevision++;
    this.labs = [...new Map([...(replace ? [] : this.labs), ...labs].map(lab => [lab.id, lab])).values()];
  }
  canEdit(labId: string, objectKey?: string) {
    return this.source === this.current() && identity.signedIn && !connectivity.offlineCopy && !oversight.viewAs && (!objectKey || !this.recordReason(objectKey)) &&
      (identity.account?.is_superuser === true || this.labs.some(lab => lab.id === labId && labCanEdit(lab)));
  }
  canEditLabProtocol(labId: string) {
    return this.canEdit(labId) && (identity.account?.is_superuser === true || this.labs.some(lab => lab.id === labId && lab.my_role === 'owner'));
  }
  recordReason(objectKey: string): string {
    if (oversight.viewAs) return READ_ONLY_REASON;
    if (this.source !== this.current()) return '';
    return this.refused[objectKey] ?? outbox.pending(objectKey).find(e => e.lastStatus === 403)?.lastError ?? '';
  }
  reject(objectKey: string, error: unknown) {
    if (error instanceof WriteError && error.status === 403) this.refused[objectKey] = error.message;
  }
}
export const timsRights = new TimsRights();

labRightsFeed.receive = (labs, replace, sequence) => timsRights.rememberLabs(labs, replace, sequence);
labRightsFeed.forbidden = refresh => { void timsRights.refreshAfterForbidden(refresh); };
