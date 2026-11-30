import { expect, it } from 'vitest';
import { render } from 'svelte/server';
import ReductionDates from '../components/tims/ReductionDates.svelte';
import ReductionRevision from '../components/tims/ReductionRevision.svelte';
import { dateRevision, unapprovedRatio, ratioRevision } from '../../tests/fixtures/tims-reduction';
it('renders aligned TIMS dates and chemistry, preserving raw precision only in tooltips',()=>{
  const html=render(ReductionDates,{props:{date:dateRevision,stale:true}}).body;
  expect(html).toContain('100.1235 ± 0.0123'); expect(html).toContain('Dates (Ma · ± 2σ)');
  expect(html).toContain('Stale'); expect(html).toContain('22.1'); expect(html).toContain('0.12');
  expect(html).toContain('title="100.123456789 ± 0.0123456 Ma');
  const visible=html.replace(/title="[^"]*"/g,''); expect(visible).not.toContain('100.123456789');
  expect(visible).not.toContain('– ± –');
});
it('renders missing date cells as one en dash with units only in the heading',()=>{
  const html=render(ReductionDates,{props:{date:null}}).body;
  expect(html.match(/>–</g)).toHaveLength(3); expect(html).not.toContain('± –');
});
it('renders friendly names, local timestamps and exact draft/earlier states without approval-history data',()=>{
  const draft=render(ReductionRevision,{props:{revision:unapprovedRatio}}).body;
  expect(draft).toContain('Avery Example'); expect(draft).toContain('Draft'); expect(draft).not.toContain('invented-author');
  const earlier=render(ReductionRevision,{props:{revision:ratioRevision}}).body;
  expect(earlier).toContain('Earlier approved'); expect(earlier).toContain('Nov');
});
