import { expect, it } from 'vitest';
import { preferredSheetVersion, sheetFirstVersions } from './spike-preference';
import { lab, sheetSolutions, sheetVersion, publishedVersion } from '../../tests/fixtures/tims';

const solution = sheetSolutions[0];
const bottle = solution.subfractions.find(s => s.id === sheetVersion.subfraction_id)!;
it('prefers the unique current lab reduction sheet over generic lab and public versions, regardless of order or labels', () => {
  for (const registry_id of ['Invented-A', 'Invented-B', 'Invented-C']) {
    const shuffled = { ...solution, registry_id, name: registry_id, subfractions: [...solution.subfractions].reverse().map(s => ({ ...s, versions: [...s.versions].reverse() })) };
    expect(preferredSheetVersion(shuffled, lab)?.version.id).toBe(sheetVersion.id);
  }
  expect(preferredSheetVersion(solution, lab, bottle.id)?.version.id).toBe(sheetVersion.id);
  expect(preferredSheetVersion(solution, lab, publishedVersion.subfraction_id)).toBeNull();
});
it('does not infer a default from another lab, a public sheet, inactive solution, or historical version', () => {
  expect(preferredSheetVersion(solution, '')).toBeNull();
  expect(preferredSheetVersion(solution, 'another-lab')).toBeNull();
  expect(preferredSheetVersion({ ...solution, active: false }, lab)).toBeNull();
  expect(preferredSheetVersion({ ...solution, lab_id: 'another-lab' }, lab)).toBeNull();
  expect(preferredSheetVersion({ ...solution, subfractions: [{ ...bottle, lab_id: null }] }, lab)).toBeNull();
  for (const status of ['superseded', 'withdrawn'] as const) {
    expect(preferredSheetVersion({ ...solution, subfractions: [{ ...bottle, versions: [{ ...sheetVersion, status }] }] }, lab)).toBeNull();
  }
});
it('leaves multiple sheet versions or bottles unresolved until the user chooses a scope', () => {
  const second = { ...bottle, id: 'invented-second-bottle', versions: [{ ...sheetVersion, id: 'invented-other-sheet' }] };
  const ambiguous = { ...solution, subfractions: [...solution.subfractions, second] };
  expect(preferredSheetVersion(ambiguous, lab)).toBeNull();
  expect(preferredSheetVersion(ambiguous, lab, second.id)?.version.id).toBe('invented-other-sheet');
  expect(preferredSheetVersion({ ...solution, subfractions: [{ ...bottle, versions: [...bottle.versions, ...second.versions] }] }, lab)).toBeNull();
});
it('uses only the source key, not version labels or source display text', () => {
  const impostor = { ...sheetVersion, source: 'invented-other', version: 'sheet-template', source_display: 'Cached tracer blocks in UPbR26XML reduction workbook' };
  expect(preferredSheetVersion({ ...solution, subfractions: [{ ...bottle, versions: [impostor] }] }, lab)).toBeNull();
});
it('offers the sheet first without removing alternatives, mutating input, or reordering other versions', () => {
  const original = [...bottle.versions];
  const ordered = sheetFirstVersions(bottle, lab);
  expect(ordered[0].id).toBe(sheetVersion.id);
  expect(ordered.slice(1)).toEqual(original.filter(v => v.id !== sheetVersion.id));
  expect(bottle.versions).toEqual(original);
  expect(sheetFirstVersions(bottle, 'another-lab')).toEqual(original);
});
