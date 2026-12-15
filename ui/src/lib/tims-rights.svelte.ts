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
  private refused = $state<Record<string, string>>({});
  private current() { return JSON.stringify([identity.target?.server, identity.account?.id ?? identity.account?.username, identity.revision]); }
  async load() {
    const source = this.current(), gen = ++this.generation, answer = this.answerRevision;
    if (source !== this.source) { this.labs = []; this.refused = {}; }
    this.source = source; this.error = '';
    try {
      const page = await firstPage<LabRight>('/v1/labs');
      if (source === this.current() && gen === this.generation && answer === this.answerRevision && !page.offlineCopy && (!page.cached || this.freshSource !== source)) {
        this.rememberLabs(page.items, true);
        if (!page.cached) this.freshSource = source;
      }
    } catch (error) { if (source === this.current() && gen === this.generation && answer === this.answerRevision) { this.labs = []; this.error = String(error); } }
  }
  /** A fresh first page replaces rights, so omitted/revoked labs cannot survive. */
  rememberLabs(labs: LabRight[], replace = false, sequence?: number) {
    if (sequence !== undefined) {
      if (sequence < this.latestFirstPage) return;
      if (replace) this.latestFirstPage = sequence;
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
