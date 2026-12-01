import type { FractionOut, FractionPatch } from './tims-api';
/** Validate decimal text lexically. Never pass a specimen weight through binary64. */
export function sampleWeight(value: string): string | null {
  const text = value;
  if (text === '') return null;
  if (/\s/.test(text) || !/^(?:0|[1-9][0-9]{0,3})(?:\.[0-9]{1,6})?$/.test(text)) throw new Error('Use a plain decimal sample weight in mg with at most six decimal places.');
  const [whole,fraction='']=text.split('.'), scaled=BigInt(whole+fraction.padEnd(6,'0'));
  if (scaled<=0n || scaled>1000000000n) throw new Error('Sample weight must be greater than zero and at most 1000 mg.');
  return fraction ? `${whole}.${fraction.replace(/0+$/, '')}`.replace(/\.$/, '') : whole;
}
export function sampleWeightPatch(value: string, estimated: boolean, weight = true, estimate = true): FractionPatch {
  return {...(weight ? {sample_weight_mg:sampleWeight(value)} : {}), ...(estimate ? {sample_weight_estimated:estimated} : {})};
}
export type SampleWeightFields = Pick<FractionOut,'sample_weight_mg'|'sample_weight_estimated'>;
/** Decimal spellings in historical snapshots may be padded; compare exact values. */
export const sampleWeightKey = (fraction: SampleWeightFields) => sampleWeight(fraction.sample_weight_mg ?? '');
export function sampleWeightChanges(fractions: SampleWeightFields[], value: string, estimated: boolean, weight: boolean, estimate: boolean): FractionPatch {
  const patch = sampleWeightPatch(value,estimated,weight,estimate);
  if ('sample_weight_mg' in patch && fractions.every(f=>sampleWeightKey(f)===patch.sample_weight_mg)) delete patch.sample_weight_mg;
  if ('sample_weight_estimated' in patch && fractions.every(f=>(f.sample_weight_estimated??true)===estimated)) delete patch.sample_weight_estimated;
  return patch;
}
export function sampleWeightLabel(fraction?: Pick<FractionOut,'sample_weight_mg'|'sample_weight_estimated'> | null): string {
  if (!fraction?.sample_weight_mg) return 'Not recorded';
  return `${sampleWeightKey(fraction)} mg · ${(fraction.sample_weight_estimated ?? true) ? 'estimated' : 'measured'}`;
}
