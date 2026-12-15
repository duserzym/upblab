import { expect, it } from 'vitest';
import { chooseTimsLab, labCanEdit, uploadLabs, type TimsLab } from './tims-labs';
const labs: TimsLab[] = [
  { id: 'view', my_role: null, can_edit: false },
  { id: 'edit', my_role: null, can_edit: true },
  { id: 'member', my_role: 'member', can_edit: true },
  { id: 'owner', my_role: 'owner', can_edit: true },
  { id: 'old-member', my_role: 'member' },
  { id: 'old-view', my_role: null },
  { id: 'revoked', my_role: 'member', can_edit: false },
];
it('offers every readable lab and restores a saved view or edit lab without membership', () => {
  expect(chooseTimsLab(labs)).toBe('view');
  expect(chooseTimsLab(labs, 'view')).toBe('view');
  expect(chooseTimsLab(labs, 'edit')).toBe('edit');
  expect(chooseTimsLab(labs, 'removed')).toBe('view');
  expect(chooseTimsLab([], 'view')).toBe('');
});
it('only offers editable upload destinations, with the exact old-server fallback', () => {
  expect(uploadLabs(labs).map(l => l.id)).toEqual(['edit', 'member', 'owner', 'old-member']);
  expect(uploadLabs(labs, true)).toEqual(labs);
  expect(labCanEdit({ id: 'old-unknown' })).toBe(false);
});
it('keeps thousands of labs local and in server order without per-row requests', () => {
  const many = Array.from({ length: 5000 }, (_, i) => ({ id: `invented-${i}`, can_edit: i % 2 === 0, my_role: null }));
  expect(uploadLabs(many)).toHaveLength(2500);
  expect(chooseTimsLab(many, 'invented-4999')).toBe('invented-4999');
  expect(chooseTimsLab(many.filter(l => l.id !== 'invented-4999'), 'invented-4999')).toBe('invented-0');
});
