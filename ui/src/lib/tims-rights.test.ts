import { afterEach, beforeEach, expect, it, vi } from 'vitest';
vi.mock('./identity.svelte', () => ({ identity: { target: { server: 'https://synthetic.example' }, revision: 0, signedIn: true, account: { is_superuser: false } } }));
vi.mock('./tims-api', () => ({ firstPage: vi.fn() }));
vi.mock('./outbox.svelte', () => ({ outbox: { pending: () => [] } }));
import { identity } from './identity.svelte';
import { firstPage } from './tims-api';
import { TimsRights } from './tims-rights.svelte';
import { oversight, READ_ONLY_REASON, WriteError } from './oversight.svelte';
afterEach(() => { vi.useRealTimers(); });
beforeEach(() => { vi.clearAllMocks(); oversight.reset(); identity.revision = 0; identity.account!.is_superuser = false; vi.mocked(firstPage).mockResolvedValue({ items: [{ id: 'member-lab', my_role: 'member' }, { id: 'owner-lab', my_role: 'owner' }, { id: 'visible-lab', my_role: null }], nextCursor: null, more: async () => null } as never); });
it('keeps old-server membership and superuser access; a refusal stays on the record', async () => {
  const rights = new TimsRights(); await rights.load();
  expect(rights.canEdit('member-lab')).toBe(true); expect(rights.canEdit('owner-lab')).toBe(true); expect(rights.canEdit('visible-lab')).toBe(false);
  identity.account!.is_superuser = true; expect(rights.canEdit('unrelated')).toBe(true);
  rights.reject('fraction:f', new WriteError(403, { code: 'forbidden', detail: 'Only members of this lab may edit.' }, 'Server returned 403: Only members of this lab may edit.'));
  expect(rights.recordReason('fraction:f')).toContain('Only members of this lab may edit.'); expect(rights.canEdit('member-lab', 'fraction:f')).toBe(false);
  oversight.select({ username: 'synthetic-viewer', name: 'Synthetic' }); expect(rights.canEdit('member-lab')).toBe(false); expect(rights.recordReason('fraction:f')).toBe(READ_ONLY_REASON);
  oversight.reset(); identity.revision++; expect(rights.canEdit('member-lab')).toBe(false); expect(rights.recordReason('fraction:f')).toBe('');
});
it('publishes lab rights progressively, adds further pages on demand, and fails closed if loading fails', async () => {
  const more = vi.fn(async () => ({ items: [{ id: 'second', my_role: 'member' }], nextCursor: null, more: async () => null }));
  vi.mocked(firstPage).mockResolvedValueOnce({ items: [], nextCursor: 'opaque', more } as never);
  const rights = new TimsRights(); await rights.load(); expect(more).not.toHaveBeenCalled(); expect(rights.canEdit('second')).toBe(false);
  rights.rememberLabs((await more()).items as never); expect(more).toHaveBeenCalledTimes(1); expect(rights.canEdit('second')).toBe(true);
  vi.mocked(firstPage).mockRejectedValueOnce(new Error('Server returned 503: maintenance')); await rights.load({ force: true }); expect(rights.error).toContain('503'); expect(rights.canEdit('second')).toBe(false);
});

it('limits lab protocol editing to owners and superusers and respects identity and view-as', async () => {
  const rights = new TimsRights(); await rights.load();
  expect(rights.canEditLabProtocol('member-lab')).toBe(false);
  expect(rights.canEditLabProtocol('owner-lab')).toBe(true);
  expect(rights.canEditLabProtocol('visible-lab')).toBe(false);
  identity.account!.is_superuser = true;
  expect(rights.canEditLabProtocol('unrelated')).toBe(true);
  oversight.select({ username: 'invented', name: 'Invented' });
  expect(rights.canEditLabProtocol('owner-lab')).toBe(false);
  oversight.reset(); identity.revision++;
  expect(rights.canEditLabProtocol('owner-lab')).toBe(false);
});

it('uses explicit View and Edit rights without turning a grant into membership or ownership', async () => {
  vi.mocked(firstPage).mockResolvedValueOnce({ items: [
    { id: 'view', my_role: null, can_edit: false },
    { id: 'edit', my_role: null, can_edit: true },
    { id: 'member', my_role: 'member', can_edit: true },
    { id: 'owner', my_role: 'owner', can_edit: true },
    { id: 'denied-member', my_role: 'member', can_edit: false },
  ] } as never);
  const rights = new TimsRights(); await rights.load();
  expect(rights.canEdit('view')).toBe(false);
  expect(rights.canEdit('edit')).toBe(true);
  expect(rights.canEdit('member')).toBe(true);
  expect(rights.canEdit('denied-member')).toBe(false);
  expect(rights.canEditLabProtocol('edit')).toBe(false);
  expect(rights.canEditLabProtocol('member')).toBe(false);
  expect(rights.canEditLabProtocol('owner')).toBe(true);
  identity.account!.is_superuser = true;
  expect(rights.canEdit('view')).toBe(true);
  expect(rights.canEditLabProtocol('view')).toBe(true);
  oversight.select({ username: 'view-as', name: 'Invented' });
  expect(rights.canEdit('edit')).toBe(false);
});
it('replaces first-page rights on downgrade or revocation, including previously loaded later pages', async () => {
  const rights = new TimsRights(); await rights.load();
  rights.rememberLabs([{ id: 'later', my_role: null, can_edit: true }]);
  expect(rights.canEdit('later')).toBe(true);
  vi.mocked(firstPage).mockResolvedValueOnce({ items: [{ id: 'member-lab', my_role: 'member', can_edit: false }] } as never);
  await rights.load({ force: true });
  expect(rights.canEdit('member-lab')).toBe(false);
  expect(rights.canEdit('owner-lab')).toBe(false);
  expect(rights.canEdit('later')).toBe(false);
  vi.mocked(firstPage).mockResolvedValueOnce({ items: [{ id: 'later', my_role: null, can_edit: true }] } as never);
  await rights.load({ force: true }); expect(rights.canEdit('later')).toBe(true);
  expect(firstPage).toHaveBeenLastCalledWith('/v1/labs');
});
it('does not restore stale rights from an older in-flight first page or cursor page', () => {
  const rights = new TimsRights();
  rights.rememberLabs([{ id: 'edit', my_role: null, can_edit: true }], true, 1);
  rights.rememberLabs([], true, 4);
  rights.rememberLabs([{ id: 'edit', my_role: null, can_edit: true }], false, 3);
  rights.rememberLabs([{ id: 'edit', my_role: null, can_edit: true }], true, 2);
  expect(rights.canEdit('edit')).toBe(false);
  rights.rememberLabs([{ id: 'edit', my_role: null, can_edit: true }], false, 5);
  expect(rights.canEdit('edit')).toBe(true);
});
it('does not let an in-flight load overwrite a fresher lab answer', async () => {
  let finish!: (page: never) => void;
  vi.mocked(firstPage).mockReturnValueOnce(new Promise(resolve => finish = resolve));
  const rights = new TimsRights(), pending = rights.load();
  rights.rememberLabs([{ id: 'edit', my_role: null, can_edit: false }], true, 2);
  finish({ items: [{ id: 'edit', my_role: null, can_edit: true }] } as never);
  await pending; expect(rights.canEdit('edit')).toBe(false);
});
it('allows an initial cached membership for offline edits but never replaces fresh revocation with it', async () => {
  const rights = new TimsRights();
  vi.mocked(firstPage).mockResolvedValueOnce({ items: [{ id: 'lab', my_role: 'member' }], cached: true } as never);
  await rights.load(); expect(rights.canEdit('lab')).toBe(true);
  rights.rememberLabs([], true, 2);
  vi.mocked(firstPage).mockResolvedValueOnce({ items: [{ id: 'lab', my_role: 'member' }], cached: true } as never);
  await rights.load({ force: true }); expect(rights.canEdit('lab')).toBe(false);
});
it('keeps offline copies read-only even with owner or superuser rights', async () => {
  const { connectivity } = await import('./connectivity.svelte');
  const rights = new TimsRights(); await rights.load(); identity.account!.is_superuser = true;
  connectivity.offlineCopy = 'Invented copy';
  try { expect(rights.canEdit('owner-lab')).toBe(false); expect(rights.canEditLabProtocol('owner-lab')).toBe(false); }
  finally { connectivity.offlineCopy = null; }
});

it('shares pending reads, throttles reentry and focus for 60 seconds, then sees changed grants', async () => {
  vi.useFakeTimers();
  const rights = new TimsRights();
  const initial = rights.load();
  expect(rights.load()).toBe(initial);
  await initial;
  for (let i = 0; i < 10; i++) await rights.load();
  expect(firstPage).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(59_999);
  await rights.load(); expect(firstPage).toHaveBeenCalledTimes(1);
  vi.mocked(firstPage).mockResolvedValueOnce({ items: [{ id: 'member-lab', can_edit: false }] } as never);
  await vi.advanceTimersByTimeAsync(1);
  await rights.load(); expect(firstPage).toHaveBeenCalledTimes(2);
  expect(rights.canEdit('member-lab')).toBe(false);
  expect(rights.canEdit('owner-lab')).toBe(false);
  identity.revision++;
  await rights.load(); expect(firstPage).toHaveBeenCalledTimes(3);
});
it('uses a fresh first-page answer from another screen to start freshness, but not a cursor page', async () => {
  vi.useFakeTimers();
  const rights = new TimsRights();
  rights.rememberLabs([{ id: 'lab', can_edit: true }], true, 1);
  await vi.advanceTimersByTimeAsync(59_999);
  rights.rememberLabs([{ id: 'later', can_edit: true }], false, 2);
  await rights.load(); expect(firstPage).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  await rights.load(); expect(firstPage).toHaveBeenCalledTimes(1);
});
it('bypasses freshness after a 403 and ignores pre-refusal in-flight answers', async () => {
  const { labRightsFeed } = await import('./tims-labs');
  const rights = new TimsRights(); await rights.load();
  const oldSequence = labRightsFeed.sequence;
  vi.mocked(firstPage).mockResolvedValueOnce({ items: [] } as never);
  const pending = rights.refreshAfterForbidden();
  rights.rememberLabs([{ id: 'member-lab', my_role: 'member' }], true, oldSequence);
  await pending;
  expect(firstPage).toHaveBeenCalledTimes(2);
  expect(rights.canEdit('member-lab')).toBe(false);
});
it('bounds repeated large-list refreshes to one read per freshness window', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  const items = Array.from({ length: 5000 }, (_, i) => ({ id: `invented-${i}`, can_edit: true }));
  vi.mocked(firstPage).mockResolvedValue({ items } as never);
  const unthrottled = new TimsRights(), before = performance.now();
  for (let i = 0; i < 21; i++) await unthrottled.load({ force: true });
  const beforeMs = performance.now() - before;
  expect(firstPage).toHaveBeenCalledTimes(21);
  vi.mocked(firstPage).mockClear();
  const rights = new TimsRights(), started = performance.now();
  for (let i = 0; i < 21; i++) await rights.load();
  console.info(`Mock rights freshness: rows=5000, triggers=21, unthrottled_reads=21, unthrottled_ms=${beforeMs.toFixed(2)}, throttled_reads=${vi.mocked(firstPage).mock.calls.length}, throttled_ms=${(performance.now() - started).toFixed(2)}`);
  expect(firstPage).toHaveBeenCalledTimes(1);
  expect(rights.labs).toHaveLength(5000);
});

it('fails closed on a labs 403 without recursively fetching or accepting an older pending page', async () => {
  const rights = new TimsRights(); await rights.load();
  let finish!: (page: never) => void;
  vi.mocked(firstPage).mockReturnValueOnce(new Promise(resolve => finish = resolve));
  const pending = rights.load({ force: true });
  await rights.refreshAfterForbidden(false);
  expect(rights.canEdit('member-lab')).toBe(false);
  expect(rights.error).toContain('403');
  finish({ items: [{ id: 'member-lab', my_role: 'member' }] } as never);
  await pending;
  expect(rights.canEdit('member-lab')).toBe(false);
  expect(firstPage).toHaveBeenCalledTimes(2);
});
