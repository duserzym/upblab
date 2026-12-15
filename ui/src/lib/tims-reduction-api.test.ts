import { beforeEach, expect, it, vi } from 'vitest';
vi.mock('./identity.svelte', () => ({ identity: { target: { server: 'https://invented.example' }, account: { id: 'invented' }, revision: 0, get: vi.fn() } }));
vi.mock('./outbox.svelte', () => ({ outbox: { enqueue: vi.fn() } }));
vi.mock('./tims-rights.svelte', () => ({ timsRights: { canEdit: vi.fn(() => true) } }));
import { identity } from './identity.svelte';
import { reduction } from './tims-reduction-api';
import { outbox } from './outbox.svelte';
import { oversight } from './oversight.svelte';
import { timsRights } from './tims-rights.svelte';
import { reductionRows, fractionId, run, ratioRevision } from '../../tests/fixtures/tims-reduction';
beforeEach(() => { vi.clearAllMocks(); oversight.reset(); vi.mocked(timsRights.canEdit).mockReturnValue(true); vi.mocked(identity.get).mockResolvedValue({ status: 200, body: reductionRows }); });
it('uses exactly one selector and one bounded overview per visible page', async () => {
  const cursor = 'opaque&other=server';
  vi.mocked(identity.get).mockResolvedValueOnce({ status: 200, body: reductionRows, nextCursor: cursor });
  const page = await reduction.overview({ fraction_ids: [fractionId] });
  expect(page.items).toHaveLength(2); expect(page.items[0].sample_weight_mg).toBe('0.01'); expect(page.items[0].sample_weight_estimated).toBe(true); expect(page.items[1].sample_weight_mg).toBeNull(); expect(page.items[0].latest_ratio?.created_by_name).toBe('Avery Example'); expect(page.items[0].ratio_revision_count).toBe(3); expect(identity.get).toHaveBeenCalledTimes(1);
  expect(vi.mocked(identity.get).mock.calls[0][0]).toContain(`fraction_ids=${fractionId}`);
  await page.more(); const url = new URL(vi.mocked(identity.get).mock.calls[1][0], 'https://invented.example');
  expect(url.searchParams.get('after')).toBe(cursor); expect(url.searchParams.get('fraction_ids')).toBe(fractionId);
  expect(() => reduction.overview({ fraction_ids: [] })).toThrow('1–500');
  expect(() => reduction.overview({ sample_id: 'a', batch_id: 'b' } as never)).toThrow('exactly one');
});
it('pages thousands of invented fractions without per-row calls and measures request count/time', async () => {
  const rows = Array.from({length: 5000}, (_, index) => ({...reductionRows[0], fraction_id: `invented-${index}`}));
  vi.mocked(identity.get).mockImplementation(async path => {
    const params = new URL(path, 'https://invented.example').searchParams, offset = Number(params.get('after') ?? 0);
    expect(params.get('limit')).toBe('500'); expect(params.get('batch_id')).toBe('invented-batch');
    return { status: 200, body: rows.slice(offset, offset + 500), nextCursor: offset < 4500 ? String(offset + 500) : undefined } as never;
  });
  const start = performance.now(); let page = await reduction.overview({ batch_id: 'invented-batch' }), count = page.items.length;
  expect(count).toBe(500); expect(identity.get).toHaveBeenCalledTimes(1);
  while (page.nextCursor) { page = (await page.more())!; count += page.items.length; }
  expect(count).toBe(5000); expect(identity.get).toHaveBeenCalledTimes(10);
  console.info(`Reduction overview, mock transport: round 1: 10 requests; round 2: 5000 rows / 10 pages / 10 requests in ${(performance.now() - start).toFixed(2)} ms. First 500 rows use 1 request.`);
});
it('queues approval with exact hash and both expected checks; never republishes canonical JSON', async () => {
  await reduction.makeCurrent('lab', fractionId, 'ratio', ratioRevision, null);
  expect(outbox.enqueue).toHaveBeenCalledWith({ method: 'POST', objectKey: `reduction:${fractionId}`, path: `/v1/tims/reduction/fractions/${fractionId}/current`, body: { kind: 'ratio', revision_id: ratioRevision.id, revision_hash: ratioRevision.revision_hash, expected_current_id: null, expected_parent_id: null } });
});
it('queues explicit state/link edits with notes and expected values, respecting rights and view-as', async () => {
  await reduction.state(run, 'superseded', 'Invented rerun'); await reduction.link(run, null, 'Explicit unlink');
  expect(vi.mocked(outbox.enqueue).mock.calls[0][0].body).toEqual({ state: 'superseded', expected_state: 'usable', note: 'Invented rerun' });
  expect(vi.mocked(outbox.enqueue).mock.calls[1][0].body).toEqual({ fraction_id: null, expected_fraction_id: fractionId, note: 'Explicit unlink' });
  expect(() => reduction.state(run, 'superseded', '  ')).toThrow('note');
  vi.mocked(timsRights.canEdit).mockReturnValue(false); expect(() => reduction.state(run, 'superseded', 'Note')).toThrow('TIMS editing access');
  oversight.select({ username: 'invented', name: 'Invented' }); expect(() => reduction.makeCurrent('lab', fractionId, 'ratio', ratioRevision, null)).toThrow('read-only');
});
it('reads immutable details, parameters, paged revision lists, runs and approvals through the existing identity cache', async () => {
  vi.mocked(identity.get).mockResolvedValue({status:200,body:[]});
  await reduction.revisions('date', fractionId); await reduction.acquisitions(fractionId); await reduction.approvals(fractionId);
  const canonical = '{"a":-0.0,"b":1.0,"c":1e-07,"d":1e+20,"é":0.12345678901234566}';
  vi.mocked(identity.get).mockResolvedValue({status:200,body:{...ratioRevision,canonical_row:canonical}});
  expect((await reduction.revision('ratio', ratioRevision.id)).canonical_row).toBe(canonical);
  await reduction.parameters('parameter');
  expect(vi.mocked(identity.get).mock.calls.map(([path])=>path)).toContain(`/v1/tims/reduction/fractions/${fractionId}/approvals?limit=50`);
});
it('preserves status/server explanation and rejects responses from a changed identity', async () => {
  vi.mocked(identity.get).mockResolvedValueOnce({status:403,body:{detail:'Synthetic lab access denied'}});
  await expect(reduction.overview({batch_id:'b'})).rejects.toThrow('403: Synthetic lab access denied');
  vi.mocked(identity.get).mockImplementationOnce(async () => {identity.revision++;return {status:200,body:reductionRows} as never;});
  await expect(reduction.overview({batch_id:'b'})).rejects.toThrow('account or server changed');
});
it('keeps offline copies readable but never treats them as a successful conflict refresh', async () => {
  vi.mocked(identity.get).mockResolvedValue({status:200,body:reductionRows,cached:{reason:'unreachable',asOf:'2026-11-29T12:00:00Z'}} as never);
  expect((await reduction.overview({fraction_ids:[fractionId]})).items).toHaveLength(2);
  await expect(reduction.overview({fraction_ids:[fractionId]},true)).rejects.toThrow('Could not revalidate');
});

it('rejects legacy offline summaries instead of guessing none/draft/current', async () => {
  const legacy = {...reductionRows[0]} as Partial<typeof reductionRows[0]>;
  delete legacy.latest_ratio;
  vi.mocked(identity.get).mockResolvedValueOnce({status:200,body:[legacy],cached:{reason:'unreachable'}} as never);
  await expect(reduction.overview({batch_id:'b'})).rejects.toThrow('needs an online refresh');
  const oldRevision = {...ratioRevision} as Partial<typeof ratioRevision>;
  delete oldRevision.is_current;
  vi.mocked(identity.get).mockResolvedValueOnce({status:200,body:[oldRevision]} as never);
  await expect(reduction.revisions('ratio',fractionId)).rejects.toThrow('needs an online refresh');
  vi.mocked(identity.get).mockResolvedValueOnce({status:200,body:oldRevision} as never);
  await expect(reduction.revision('ratio',ratioRevision.id)).rejects.toThrow('needs an online refresh');
});
it('validates metadata on later pages, retaining the opaque cursor and bounded request count', async () => {
  vi.mocked(identity.get).mockResolvedValueOnce({status:200,body:reductionRows,nextCursor:'legacy-page'} as never);
  const page=await reduction.overview({batch_id:'b'});
  const legacy={...reductionRows[1]} as Partial<typeof reductionRows[1]>; delete legacy.date_revision_count;
  vi.mocked(identity.get).mockResolvedValueOnce({status:200,body:[legacy]} as never);
  await expect(page.more()).rejects.toThrow('needs an online refresh');
  expect(identity.get).toHaveBeenCalledTimes(2);
});


it('offers GET date details with canonical bounded deduplicated ids while desktop details stay POST',async()=>{
  const id='abcdefab-0000-4000-8000-000000000001';
  vi.mocked(identity.get).mockResolvedValueOnce({status:200,body:{items:[ratioRevision],missing_ids:[],remaining_ids:[],too_large_ids:[],partial:false,max_response_bytes:16777216}} as never);
  await reduction.dateDetailsGet([id,id]);
  expect(vi.mocked(identity.get).mock.calls[0][0]).toBe(`/v1/tims/reduction/date-revisions/details?ids=${id}`);
  await expect(reduction.dateDetailsGet([])).rejects.toThrow('1–200');
  await expect(reduction.dateDetailsGet([id.toUpperCase()])).rejects.toThrow('canonical');
  await expect(reduction.dateDetailsGet(Array(201).fill(id))).rejects.toThrow('1–200');
  expect(identity.get).toHaveBeenCalledTimes(1);expect(outbox.enqueue).not.toHaveBeenCalled();
});
