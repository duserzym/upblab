// Small invented evidence and engine outputs; never sourced from a lab file.
import type { Acquisition, ReductionFraction, Revision } from '../../src/lib/tims-reduction-api';
export const fractionId = '11111111-1111-4111-8111-111111111111';
export const otherFractionId = '22222222-2222-4222-8222-222222222222';
export const reductionBase = { lab_id: 'synthetic-lab', created_at: '2026-11-29T12:00:00Z', created_by_id: 'invented-account', created_by_name: 'Morgan Example' };
export const run: Acquisition = { ...reductionBase, id: '33333333-3333-4333-8333-333333333333', fraction_id: fractionId, element: 'Pb', run_name: 'Invented Pb run', acquired_at: null, instrument: 'Synthetic instrument', state: 'usable', note: '', files: [{ id: '44444444-4444-4444-8444-444444444444', kind: 'xls', original_name: 'invented-run.xls', blob_id: '55555555-5555-4555-8555-555555555555', bundle_id: null, sha256: 'a'.repeat(64), size_bytes: 13, file_count: 1 }] };
export const ratioRevision: Revision = { ...reductionBase, id: '66666666-6666-4666-8666-666666666666', fraction_id: fractionId, parent_id: null, author_id: 'invented-author', created_by_name: 'Avery Example', is_current: false, ever_approved: true, engine_version: 'rawtims/synthetic', app_version: 'filament/synthetic', warnings: ['Synthetic missing U'], revision_hash: 'b'.repeat(64), parameters_id: '77777777-7777-4777-8777-777777777777', canonical_row: '{"206Pb/205Pb Mean":1.2345678901234567}' };
export const draftRatio: Revision = { ...ratioRevision, is_current: true, ever_approved: true, id: '88888888-8888-4888-8888-888888888888', parent_id: ratioRevision.id, revision_hash: 'c'.repeat(64), parameters_id: '99999999-9999-4999-8999-999999999999', canonical_row: '{"206Pb/205Pb Mean":1.2345678901234569}' };
export const unapprovedRatio: Revision = { ...ratioRevision, is_current: false, ever_approved: false, id: 'ffffffff-ffff-4fff-8fff-ffffffffffff', parent_id: draftRatio.id, revision_hash: '8'.repeat(64) };
export const dateRevision: Revision = { ...reductionBase, id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', fraction_id: fractionId, parent_id: null, author_id: 'invented-date-author', created_by_name: 'Jordan Example', is_current: true, ever_approved: true, engine_version: 'IDTIMS/synthetic', warnings: [], revision_hash: 'd'.repeat(64), ratio_revision_id: ratioRevision.id, is_stale: true, date68_ma: '100.123456789', date68_2s_ma: '0.0123456', date75_ma: '100.23456789', date75_2s_ma: '0.0234567', date76_ma: null, date76_2s_ma: null, th_u: '0.51', pb_star_pbc: '22.123456', pbc_pg: '0.1234567', settings_canonical_json: '{"th_corrected_dates":false}', canonical_results: '{"206Pb/238U date":100.123456789}' };
export const draftDate: Revision = { ...dateRevision, is_current: false, ever_approved: false, id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', parent_id: dateRevision.id, revision_hash: '9'.repeat(64) };
export const reductionRows: ReductionFraction[] = [
  { sample_weight_mg:'0.01', sample_weight_estimated:true, fraction_id: fractionId, sample_id: 'sample-a', batch_id: 'batch-synthetic', name: 'z1', runs: [run, { ...run, id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', state: 'aborted-or-empty', files: [] }], runs_truncated: false, current_ratio: draftRatio, current_date: dateRevision, latest_ratio: unapprovedRatio, latest_date: draftDate, ratio_revision_count: 3, date_revision_count: 2, date_stale: true },
  { sample_weight_mg:null, sample_weight_estimated:true, fraction_id: otherFractionId, sample_id: 'sample-a', batch_id: 'batch-synthetic', name: 'z2', runs: [], runs_truncated: false, current_ratio: null, current_date: null, latest_ratio: null, latest_date: null, ratio_revision_count: 0, date_revision_count: 0, date_stale: false },
];
export const reductionFixtures: Record<string, unknown> = {
  '/v1/tims/reduction/fractions?limit=500&batch_id=batch-synthetic': reductionRows,
  '/v1/tims/reduction/fractions?limit=500&sample_id=sample-a': reductionRows,
  [`/v1/tims/reduction/fractions?limit=500&fraction_ids=${fractionId}`]: [reductionRows[0]],
  [`/v1/tims/reduction/fractions?limit=500&fraction_ids=${fractionId}%2C${otherFractionId}`]: reductionRows,
  [`/v1/tims/reduction/acquisitions?limit=50&fraction_id=${fractionId}`]: reductionRows[0].runs,
  [`/v1/tims/reduction/ratio-revisions?limit=50&fraction_id=${fractionId}`]: [ratioRevision, draftRatio, unapprovedRatio],
  [`/v1/tims/reduction/date-revisions?limit=50&fraction_id=${fractionId}`]: [dateRevision, draftDate],
  [`/v1/tims/reduction/ratio-revisions/${ratioRevision.id}`]: ratioRevision,
  [`/v1/tims/reduction/ratio-revisions/${draftRatio.id}`]: draftRatio,
  [`/v1/tims/reduction/ratio-revisions/${unapprovedRatio.id}`]: unapprovedRatio,
  [`/v1/tims/reduction/date-revisions/${dateRevision.id}`]: dateRevision,
  [`/v1/tims/reduction/date-revisions/${draftDate.id}`]: draftDate,
  [`/v1/tims/reduction/parameter-sets/${ratioRevision.parameters_id}`]: { ...reductionBase, id: ratioRevision.parameters_id, canonical_json: '{"dead_time_ns":18.0}', sha256: 'e'.repeat(64) },
  [`/v1/tims/reduction/parameter-sets/${draftRatio.parameters_id}`]: { ...reductionBase, id: draftRatio.parameters_id, canonical_json: '{"dead_time_ns":19.0}', sha256: 'f'.repeat(64) },
  [`/v1/tims/reduction/fractions/${fractionId}/approvals?limit=50`]: [{ ...reductionBase, id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', kind: 'ratio', reviewer_name: 'Morgan Example', previous_id: ratioRevision.id, revision_id: draftRatio.id, revision_hash: draftRatio.revision_hash }, { ...reductionBase, id: '00000000-0000-4000-8000-000000000001', kind: 'ratio', reviewer_name: 'Morgan Example', previous_id: null, revision_id: ratioRevision.id, revision_hash: ratioRevision.revision_hash }],
};
