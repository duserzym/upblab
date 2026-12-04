import { expect, it } from 'vitest';
import { batch } from '../../tests/fixtures/tims';
import { recordedMethods } from './tims-methods';
import type { BatchDetail, StepOut } from './tims-api';

function specimen(): BatchDetail {
  const copy = structuredClone(batch), ca = copy.steps.find(step => step.method_code === 'SP-TIMS-CA')!;
  copy.recipe_snapshot = [{ method_code: ca.method_code, parameters: { temperature_c: 190, duration_h: 12, acid: '29 M HF' } }];
  ca.parameters = { temperature_c: 190, duration_h: 12, acid: '29 M HF', acid_molarity: 29 };
  ca.parameter_definitions = [{ name: 'temperature_c', meaning: 'Temperature', unit: '°C', type: 'number' }, { name: 'duration_h', meaning: 'Duration', unit: 'h', type: 'number' }];
  copy.fraction_step_records = [{ ...copy.fraction_step_records[0], fraction_id: copy.fractions[0].id, step_id: ca.id, parameters: { temperature_c: 200 }, performed_on: '2026-11-08', operator_name: 'Invented analyst' }];
  return copy;
}
it('flags saved capsule CA values against the immutable recipe snapshot, with units and all recorded fields', () => {
  const copy = specimen(), method = recordedMethods(copy, copy.fractions[0].id).find(method => method.method.toLowerCase().includes('abrasion'))!;
  expect(method.fields.find(field => field.key === 'temperature_c')).toMatchObject({ label: 'Temperature', value: '200 °C', difference: 'Differs from recipe: 190 °C' });
  expect(method.fields.find(field => field.key === 'duration_h')).toMatchObject({ value: '12 h', difference: null });
  expect(method.fields.find(field => field.key === 'acid')).toMatchObject({ value: '29 M HF' });
  expect(method.fields.find(field => field.key === 'acid_molarity')).toMatchObject({ value: '29 M' });
  expect(method).toMatchObject({ performedOn: '2026-11-08', operator: 'Invented analyst', hasRecord: true });
  expect(copy.recipe_snapshot[0].parameters.temperature_c).toBe(190);
});
it('does not invent a standard when the saved recipe is absent or the parameter is absent', () => {
  const copy = specimen(); copy.recipe_snapshot = [];
  expect(recordedMethods(copy, copy.fractions[0].id).flatMap(method => method.fields).every(field => !field.difference)).toBe(true);
  copy.recipe_snapshot = [{ method_code: 'SP-TIMS-CA', parameters: { acid: '29 M HF' } }];
  expect(recordedMethods(copy, copy.fractions[0].id).flatMap(method => method.fields).every(field => !field.difference)).toBe(true);
});
it('never substitutes another fraction record or a scheduled date for the performed date', () => {
  const copy = specimen(), ca = copy.steps.find(step => step.method_code === 'SP-TIMS-CA')!;
  ca.performed_on = null;
  copy.schedule = [{ step_id: ca.id, date: '2026-12-12', method_code: ca.method_code, step_name: ca.method_name, capsule_count: 1, minerals: ['zircon'] }];
  const method = recordedMethods(copy, copy.fractions[1].id).find(method => method.id === ca.id)!;
  expect(method).toMatchObject({ performedOn: null, scheduledOn: '2026-12-12', hasRecord: false });
  expect(method.fields.find(field => field.key === 'temperature_c')?.value).toBe('190 °C');
});
it('keeps explicit missing and zero values, and compares equivalent numeric strings correctly', () => {
  const copy = specimen(); copy.fraction_step_records[0].parameters = { temperature_c: '190', duration_h: 0, acid: null, rinsed: false };
  const fields = recordedMethods(copy, copy.fractions[0].id).find(method => method.id === copy.fraction_step_records[0].step_id)!.fields;
  expect(fields.find(field => field.key === 'temperature_c')?.difference).toBeNull();
  expect(fields.find(field => field.key === 'duration_h')).toMatchObject({ value: '0 h', difference: 'Differs from recipe: 12 h' });
  expect(fields.find(field => field.key === 'acid')).toMatchObject({ value: 'Not recorded', difference: null });
  expect(fields.find(field => field.key === 'rinsed')?.value).toBe('false');
});
it('does not falsely align duplicate method codes when the stored recipe lacks step links', () => {
  const copy = specimen(), ca = copy.steps.find(step => step.method_code === 'SP-TIMS-CA')!;
  copy.steps.push({ ...ca, id: 'second-ca', ordinal: 99 });
  const caMethods = recordedMethods(copy, copy.fractions[0].id).filter(method => [ca.id, 'second-ca'].includes(method.id));
  expect(caMethods.every(method => method.comparison.includes('repeated method'))).toBe(true);
  expect(caMethods.flatMap(method => method.fields).every(field => !field.difference)).toBe(true);
});
it('shows Z1/Z2 and arbitrary column/loading parameters without filtering them out', () => {
  const copy = specimen(), template = copy.steps[0];
  const step = (code: string, ordinal: number, parameters: Record<string, unknown>): StepOut => ({ ...template, id: code, method_code: `SP-TIMS-${code}`, method_name: code, ordinal, parameters, parameter_definitions: [], performed_on: '2026-11-09' });
  copy.steps = [step('DISS', 1, { temperature_c: 220, duration_h: 48, acid: '29 M HF' }), step('CHLOR', 2, { acid: '6 M HCl' }), step('COL', 3, { scheme: 'HBr-HCl', loading_acid: '1 M HBr' }), step('LOAD', 4, { silica_gel_ul: 3 })];
  const methods = recordedMethods(copy, copy.fractions[0].id);
  expect(methods.map(method => method.name)).toEqual(['Z1: Total dissolution', 'Z2: HCl conversion', 'COL', 'LOAD']);
  expect(methods[2].fields.find(field => field.key === 'loading_acid')?.value).toBe('1 M HBr');
  expect(methods[3].fields.find(field => field.key === 'silica_gel_ul')?.value).toBe('3');
});
