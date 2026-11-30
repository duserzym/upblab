import { expect, it } from 'vitest';
import { canonicalLeaves, changedCanonical, nextReduction, runChip, stored, formatTimsPair, formatTimsNumber, formatTimsRatio, formatTimsMetric, revisionState, overviewRevisions, personName, timsPairTitle } from './tims-reduction-display';
import { reductionRows, run, ratioRevision, draftRatio, unapprovedRatio, dateRevision, draftDate } from '../../tests/fixtures/tims-reduction';
it('displays stored precision and explicit unavailable values without calculating', () => {
  expect(stored('100.123456789123456789')).toBe('100.123456789123456789'); expect(stored(0)).toBe('0'); expect(stored(null)).toBe('–');
  expect(runChip([], 'U')).toBe('U: none'); expect(runChip(reductionRows[0].runs, 'Pb')).toBe('Pb: attached, 1 aborted, 1 rerun');
  expect(runChip([{...run,state:'superseded'}], 'Pb', true)).toBe('Pb: superseded (partial)');
  expect(nextReduction(reductionRows[1]).label).toBe('Attach runs'); expect(nextReduction({...reductionRows[0],current_ratio:null,latest_ratio:null,latest_date:null}).label).toBe('Reduce in filament'); expect(nextReduction(reductionRows[0]).label).toBe('Review draft'); expect(nextReduction({...reductionRows[0],latest_ratio:draftRatio,latest_date:dateRevision}).app).toBe('idtims');
});
it('compares exact canonical number spellings, nested settings, escaped keys and unknown engine fields', () => {
  const left = '{"large":9007199254740992,"nested":{"x/y~z":[-0.0,1e-07]},"unknown":"é"}';
  const right = '{"large":9007199254740993,"nested":{"x/y~z":[0.0,1e-07]},"unknown":"é"}';
  expect(canonicalLeaves(left)['/nested/x~1y~0z/0']).toBe('-0.0');
  expect(changedCanonical(left,right)).toEqual([{key:'/large',before:'9007199254740992',after:'9007199254740993'},{key:'/nested/x~1y~0z/0',before:'-0.0',after:'0.0'}]);
  expect(changedCanonical('{"removed":{},"str":"a\\\"b"}', '{"added":[],"str":"a\\\"b"}')).toHaveLength(2);
});
it('rejects invalid canonical documents rather than silently comparing partial payloads', () => {
  for(const text of ['[]','{"a":1','{"a":1}tail','{"a" 1}','{"a":"unterminated}']) expect(()=>canonicalLeaves(text)).toThrow();
});

it.each([
  ['1095.4818','0.3167','1095.482 ± 0.317'],
  ['1.23456','0.09996','1.235 ± 0.100'],
  ['123456','1234','123460 ± 1230'],
  ['12345','999.6','12350 ± 1000'],
  ['0','0.3167','0.000 ± 0.317'],
  ['1095.481234','0','1095.48 ± 0'],
  ['1095.481234',null,'1095.48'],
  ['1095.481234','-1','1095.48'],
  ['0.0000000123456','0.00000000012346','1.2346e-8 ± 1.23e-10'],
  ['1e20','1e18','1.0000e+20 ± 1.00e+18'],
  ['5e-324','5e-324','5.00e-324 ± 5.00e-324'],
  ['0','5e-324','0.00e-324 ± 5.00e-324'],
  ['-1.2345','0.001','-1.23450 ± 0.00100'],
  [null,'1','–'],['','1','–'],['NaN','1','–'],['Infinity','1','–'],
])('formats a stored absolute pair %s ± %s without changing its precision source', (value,error,expected)=>{
  expect(formatTimsPair(value,error)).toBe(expected);
});
it('keeps percent uncertainty separate from a ratio instead of converting it to an absolute error',()=>{
  expect(formatTimsRatio('0.123456789','0.234567')).toBe('0.123457 ± 0.235%');
  expect(formatTimsRatio('0.00000001234','0.2')).toBe('1.234e-8 ± 0.200%');
  expect(formatTimsRatio(null,'0.2')).toBe('–');
  expect(formatTimsRatio('0','0')).toBe('0 ± 0%');
  expect(formatTimsNumber(Infinity)).toBe('–');
});
it('preserves raw tooltip values but gives unavailable cells no misleading units or paired dashes',()=>{
  expect(timsPairTitle('100.123456789','0.0123456')).toBe('100.123456789 ± 0.0123456 Ma · absolute 2σ (stored)');
  expect(timsPairTitle(null,null)).toBeUndefined();
  expect(timsPairTitle('1',null)).toContain('uncertainty unavailable');
});
it('formats chemistry with the requested decimal places and a single missing marker',()=>{
  expect(formatTimsMetric('0.5149','th_u')).toBe('0.51');
  expect(formatTimsMetric('22.149','pb_star_pbc')).toBe('22.1');
  expect(formatTimsMetric('100','pb_star_pbc')).toBe('100.0');
  expect(formatTimsMetric('100.001','pb_star_pbc')).toBe('100');
  expect(formatTimsMetric('123.6','pb_star_pbc')).toBe('124');
  expect(formatTimsMetric('0.125','pbc_pg')).toBe('0.13');
  expect(formatTimsMetric('0','th_u')).toBe('0.00');
  expect(formatTimsMetric(null,'pbc_pg')).toBe('–');
  expect(formatTimsMetric(NaN,'pbc_pg')).toBe('–');
});
it('classifies exact states directly from live summary flags before approval history loads',()=>{
  expect(revisionState(null).text).toBe('None');
  expect(revisionState({...ratioRevision,is_current:undefined,ever_approved:undefined} as never).text).toBe('Refresh needed');
  expect(revisionState(draftRatio).text).toBe('Current');
  expect(revisionState(unapprovedRatio).text).toBe('Draft');
  expect(revisionState(ratioRevision).text).toBe('Earlier approved');
  expect(personName('Avery Example')).toBe('Avery Example'); expect(personName(null)).toBe('Unknown person');
});
it('preserves a current result alongside its latest draft, including independent date staleness',()=>{
  const dates=overviewRevisions({...dateRevision,is_stale:false},draftDate);
  expect(dates.map(row=>row.is_stale)).toEqual([false,true]);
  expect(dates.map(row=>revisionState(row).text)).toEqual(['Current','Draft']);
  expect(overviewRevisions(draftRatio,unapprovedRatio)).toEqual([draftRatio,unapprovedRatio]);
  expect(overviewRevisions(draftRatio,draftRatio)).toEqual([draftRatio]);
});
it('retains an earlier-approved latest revision after the pointer explicitly returns to an older branch',()=>{
  const current={...ratioRevision,is_current:true}, latest={...draftRatio,is_current:false};
  expect(overviewRevisions(current,latest).map(row=>revisionState(row).text)).toEqual(['Current','Earlier approved']);
});
