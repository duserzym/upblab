import {expect,it} from 'vitest';
import {dates,reviewBatch,compileLaserRows,laserSessions} from '../../tests/fixtures/review5b';
import {batch} from '../../tests/fixtures/tims';
import {timsSpot} from './tims-review';
import {ratioMarks} from '../components/review/plot-data';
import {markBounds} from '../components/review/plot-bounds';
import {clusterBounds} from '../components/review/plot-viewport';
import {concordiaLabels,visibleConcordiaAges,type ConcordiaMode} from './concordia';
it('extends the Review run without changing the shared chemistry fixtures',()=>{
  expect(batch.fractions).toHaveLength(2);expect(reviewBatch.fractions).toHaveLength(10);
  expect(Object.values(reviewBatch.capsule_map).filter(Boolean)).toHaveLength(10);
  expect(dates.map(d=>d.fraction_id)).toEqual(reviewBatch.fractions.map(f=>f.id));
  expect(reviewBatch.steps.every(s=>s.performed_on?.startsWith('2026-11-'))).toBe(true);
});
it.each(['wetherill','tw'] as ConcordiaMode[])('keeps the reference curve and age labels inside default and cluster %s views',mode=>{
  const rows=dates.map((d,i)=>timsSpot(d,reviewBatch.fractions[i])),marks=ratioMarks(rows,mode);
  const fit=markBounds(marks,[],false,false),cluster=clusterBounds(marks.map(m=>m.point!))!;
  expect(cluster.x[1]-cluster.x[0]).toBeLessThan((fit.x[1]-fit.x[0])/10);
  for(const b of [fit,cluster]){
    expect(visibleConcordiaAges(b.x,b.y,mode)).not.toBeNull();
    expect(concordiaLabels(b.x,b.y,mode).length).toBeGreaterThanOrEqual(3);
  }
});
it('provides three LA sessions with 25–35 spots and two primary reference materials',()=>{
  expect(compileLaserRows).toHaveLength(90);
  for(const s of laserSessions){const rows=compileLaserRows.filter(r=>r.session_id===s.id);expect(rows.length).toBeGreaterThanOrEqual(25);expect(rows.length).toBeLessThanOrEqual(35);expect(rows.every(r=>r.preferred_date_pass&&r['disc%']>0)).toBe(true);}
  expect(new Set(compileLaserRows.map(r=>r.basis.primary_reference_material)).size).toBe(2);
});

it('uses scattered LA clouds, realistic ratio errors and correlations, six discordant spots and a 1% RM offset',()=>{
  for(const row of compileLaserRows){
    expect(row.err_corr).toBeGreaterThanOrEqual(.3);expect(row.err_corr).toBeLessThanOrEqual(.7);
    for(const key of ['207Pb/235U','206Pb/238U'] as const){const percent=row[`${key}_2e`]/row[key]*100;expect(percent).toBeGreaterThanOrEqual(1);expect(percent).toBeLessThanOrEqual(2);}
  }
  expect(compileLaserRows.filter(r=>r.outlier)).toHaveLength(6);
  const means=laserSessions.map(s=>{const rows=compileLaserRows.filter(r=>r.session_id===s.id&&!r.outlier);return rows.reduce((sum,r)=>sum+r['207Pb/235U_age'],0)/rows.length;});
  expect(means[0]).toBeCloseTo(550,0);expect(means[2]/means[0]).toBeCloseTo(1.01,2);
  const ordered=compileLaserRows.filter(r=>r.session_id===laserSessions[0].id);
  expect(ordered.some((r,i)=>i>0&&r['207Pb/235U']<ordered[i-1]['207Pb/235U'])).toBe(true);
});
