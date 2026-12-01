import { resultRead, resultScope } from './review-results-api';
import { ApiReadError } from './server-error';
import { outbox } from './outbox.svelte';
import { oversight } from './oversight.svelte';
import { timsRights } from './tims-rights.svelte';

export type BlankKind = 'blank' | 'zircon' | 'both';
export type BlankBin = 'batch' | 'month';
export type BlankSource = 'reduction_pbc' | 'measured_lab_blank' | 'entered_assumption' | 'not_recorded';
export interface BlankUse {
  row_id: string; fraction_id: string; lab_id: string; batch_id: string; capsule_set_id: string; position: number;
  fraction_name: string; batch_label: string; chemistry_date: string; mineral: string | null; run_kind: string | null;
  eligibility: 'eligible' | 'not_eligible' | 'unknown'; eligibility_reason: string;
  observation_id: string | null; used_on: string; date_basis: string; source: BlankSource;
  pb_blank_pg: string | null; uncertainty_pg: string | null; uncertainty_sigma: 1 | 2 | null;
  current_date_id: string | null; current_ratio_id: string | null; date_revision_id: string | null; supersedes_id: string | null;
  publisher: string | null; engine_version: string | null; publication_key: string | null; source_hash: string | null;
  note: string; created_at: string | null; created_by_id: string | null;
  snapshot_eligibility: string | null; snapshot_reason: string | null; snapshot_mineral: string | null; snapshot_run_kind: string | null;
  superseded: boolean; is_current: boolean; stale: boolean; eligibility_mismatch: boolean;
}
export interface BlankStat {
  bin_key: string; set_key: string; batch_label: string | null; bin_date: string | null;
  n: number; n_uses: number; mean_pg: string | null; median_pg: string | null; sd_pg: string | null; min_pg: string | null; max_pg: string | null;
  n_with_uncertainty: number; n_weighted: number; n_without_uncertainty: number; n_zero_uncertainty: number;
  weighted_mean_pg: string | null; weighted_uncertainty_pg: string | null; weighted_uncertainty_sigma: 1 | null;
  excluded_uses: number; not_recorded_uses: number; stale_observations: number; eligibility_mismatches: number;
  n_reduction_pbc: number; n_measured_lab_blank: number; n_entered_assumption: number;
  excluded_reasons: Record<string, number>; not_recorded_reasons: Record<string, number>;
}
export interface BlankPage<T> { available: boolean; items: T[]; next: string | null; uncertainty_formula?: string }
export interface BlankObservationInput {
  lab_id: string; capsule_set_id: string; position: number; batch_id: string; fraction_id: string;
  source: 'measured_lab_blank' | 'entered_assumption'; pb_blank_pg: string; uncertainty_pg: string | null;
  uncertainty_sigma: 1 | 2 | null; used_on?: string; publisher: string; supersedes_id: string | null; note: string;
}
export const blankUnavailable = 'This server does not have capsule blank history yet';
const numericFields = ['pb_blank_pg', 'uncertainty_pg', 'mean_pg', 'median_pg', 'sd_pg', 'min_pg', 'max_pg', 'weighted_mean_pg', 'weighted_uncertainty_pg'];
export function blankNumber(value: unknown): number | null {
  if (typeof value !== 'string' || !/^(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$/.test(value)) return null;
  const n = Number(value); return Number.isFinite(n) && n >= 0 ? n : null;
}
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid capsule blank response.');
  return value as Record<string, unknown>;
}
function decimals(row: Record<string, unknown>, fields: string[]) {
  for (const key of fields) if (!(key in row) || row[key] !== null && blankNumber(row[key]) === null) throw new Error(`Invalid capsule blank ${key}.`);
}
function validDate(value: unknown) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0,10) === value;
}
export function parseBlankUse(value: unknown): BlankUse {
  const row = record(value);
  for (const key of ['row_id','fraction_id','lab_id','batch_id','capsule_set_id','fraction_name','batch_label','used_on','eligibility_reason','date_basis']) if (typeof row[key] !== 'string') throw new Error(`Invalid capsule blank ${key}.`);
  if (!Number.isInteger(row.position) || Number(row.position) < 1 || !['eligible','not_eligible','unknown'].includes(String(row.eligibility)) || !['reduction_pbc','measured_lab_blank','entered_assumption','not_recorded'].includes(String(row.source))) throw new Error('Invalid capsule blank classification.');
  for (const key of ['stale','superseded','is_current','eligibility_mismatch']) if (typeof row[key] !== 'boolean') throw new Error(`Invalid capsule blank ${key}.`);
  decimals(row, numericFields.slice(0,2));
  if (![null,1,2].includes(row.uncertainty_sigma as number | null) || (row.uncertainty_pg === null) !== (row.uncertainty_sigma === null)) throw new Error('Invalid capsule blank uncertainty basis.');
  if (!validDate(row.used_on)) throw new Error('Invalid capsule blank date.');
  return row as unknown as BlankUse;
}
export function parseBlankStat(value: unknown): BlankStat {
  const row = record(value);
  for (const key of ['bin_key','set_key']) if (typeof row[key] !== 'string') throw new Error(`Invalid capsule blank ${key}.`);
  if (!validDate(row.bin_date) || row.batch_label !== null && typeof row.batch_label !== 'string') throw new Error('Invalid capsule blank bin date or label.');
  decimals(row, numericFields.slice(2));
  for (const key of ['n','n_uses','n_with_uncertainty','n_weighted','n_without_uncertainty','n_zero_uncertainty','excluded_uses','not_recorded_uses','stale_observations','eligibility_mismatches','n_reduction_pbc','n_measured_lab_blank','n_entered_assumption']) if (!Number.isSafeInteger(row[key]) || Number(row[key]) < 0) throw new Error(`Invalid capsule blank ${key}.`);
  for (const key of ['excluded_reasons','not_recorded_reasons']) if (Object.values(record(row[key])).some(n => !Number.isSafeInteger(n) || Number(n) < 0)) throw new Error('Invalid capsule blank reason counts.');
  if (![null,1].includes(row.weighted_uncertainty_sigma as number | null) || (row.weighted_mean_pg === null) !== (row.weighted_uncertainty_pg === null) || (row.weighted_uncertainty_pg === null) !== (row.weighted_uncertainty_sigma === null)) throw new Error('Invalid weighted uncertainty basis.');
  return row as unknown as BlankStat;
}
async function page<T>(path: string, filters: Record<string,string>, parser: (r: unknown) => T, cursor?: string): Promise<BlankPage<T>> {
  try {
    const reply = await resultRead<unknown>(`${path}?${new URLSearchParams({limit:'200',...filters,...(cursor?{after:cursor}:{})})}`, {optional:true});
    const body = record(reply.body);
    if (!Array.isArray(body.items)) throw new Error('This server did not return capsule blank items.');
    if (cursor && cursor === reply.next) throw new Error('The server repeated a capsule blank cursor.');
    return {available:true, items:body.items.map(parser), next:reply.next, uncertainty_formula:typeof body.uncertainty_formula === 'string' ? body.uncertainty_formula : undefined};
  } catch (error) {
    if (error instanceof ApiReadError && [404,405].includes(error.status)) return {available:false,items:[],next:null};
    if(error instanceof ApiReadError && typeof error.body === 'string' && error.body.trim()) throw new ApiReadError(error.status,error.body,`Server returned ${error.status}: ${error.body.trim().slice(0,180)}`);
    throw error;
  }
}
const setPath = (set: string) => `/v1/tims/capsule-sets/${encodeURIComponent(set)}`;
export const blanks = {
  history: (set: string, position: number, kind: BlankKind = 'both', all = false, cursor?: string) => page(`${setPath(set)}/positions/${position}/blank-history`, {kind,eligibility:all?'all':'eligible'}, parseBlankUse, cursor),
  setSeries: (set: string, bin: BlankBin, kind: BlankKind = 'both', cursor?: string) => page(`${setPath(set)}/blank-series`, {bin,kind}, parseBlankStat, cursor),
  allSeries: (bin: BlankBin, kind: BlankKind = 'both', group = false, cursor?: string) => page('/v1/tims/capsule-blank-series', {bin,kind,...(group?{group:'set'}:{})}, parseBlankStat, cursor),
  add: (body: BlankObservationInput) => {
    const path = '/v1/tims/capsule-blank-observations', objectKey = `capsule_blank:${body.capsule_set_id}:${body.position}`;
    oversight.assertWritable(path);
    if (!timsRights.canEdit(body.lab_id, objectKey)) throw new Error('TIMS write permission and lab membership are required.');
    return outbox.enqueue({method:'POST',objectKey,path,body});
  },
};
export const blankScope = resultScope;
