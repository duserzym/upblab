import { formatParameter, type BatchDetail, type ParameterDefinition } from './tims-api';
import { readCapsuleNotes, readColumnNotes } from './tims-protocol';
import { stepCode } from './tims-schedule';

const common: Record<string, { name: string; unit?: string }> = {
  temperature_c: { name: 'Temperature', unit: '°C' }, duration_h: { name: 'Duration', unit: 'h' },
  duration_min: { name: 'Duration', unit: 'min' }, acid: { name: 'Acid' },
  molarity: { name: 'Molarity', unit: 'M' }, molarity_m: { name: 'Molarity', unit: 'M' },
  acid_molarity: { name: 'Acid molarity', unit: 'M' }, loading_acid: { name: 'Loading acid' },
};
const humanise = (key: string) => key.replace(/_/g, ' ').replace(/^./, letter => letter.toUpperCase());
const canonical = (value: unknown): string => JSON.stringify(value && typeof value === 'object' && !Array.isArray(value)
  ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => [key, canonical(child)])) : value);
function sameValue(a: unknown, b: unknown, definition: ParameterDefinition) {
  if (['number', 'integer'].includes(definition.type ?? '') && a !== '' && b !== '' && a != null && b != null
    && Number.isFinite(Number(a)) && Number.isFinite(Number(b))) return Number(a) === Number(b);
  return canonical(a) === canonical(b);
}

/** Read-only display of saved batch/capsule parameters against the immutable recipe copy.
 * Never fetch the current recipe: its later edits do not describe this batch.
 * Repeated method codes cannot be aligned safely without a stored recipe-step identifier.
 */
export function recordedMethods(batch: BatchDetail, fractionId: string) {
  const records = new Map(batch.fraction_step_records.filter(record => record.fraction_id === fractionId).map(record => [record.step_id, record]));
  const snapshot = new Map<string, typeof batch.recipe_snapshot>();
  for (const step of batch.recipe_snapshot ?? []) snapshot.set(step.method_code, [...(snapshot.get(step.method_code) ?? []), step]);
  const counts = new Map<string, number>();
  for (const step of batch.steps) counts.set(step.method_code, (counts.get(step.method_code) ?? 0) + 1);
  return [...batch.steps].sort((a, b) => a.ordinal - b.ordinal).map(step => {
    const record = records.get(step.id), candidates = snapshot.get(step.method_code) ?? [];
    const recipe = candidates.length === 1 && counts.get(step.method_code) === 1 ? candidates[0] : undefined;
    const parameters = { ...step.parameters, ...record?.parameters };
    const definitions = new Map((step.parameter_definitions ?? []).map(definition => [definition.config_key ?? definition.name, definition]));
    const fields = Object.entries(parameters).map(([key, value]) => {
      const definition = definitions.get(key) ?? { ...common[key], name: common[key]?.name ?? humanise(key) };
      const label = definition.meaning || common[key]?.name || humanise(definition.name);
      const recorded = value !== undefined && value !== null && value !== '';
      const comparable = recorded && recipe && Object.hasOwn(recipe.parameters, key) && recipe.parameters[key] != null && recipe.parameters[key] !== '';
      const differs = !!comparable && !sameValue(value, recipe.parameters[key], definition);
      return { key, label, value: formatParameter(definition, value, batch.spike_versions),
        difference: differs ? `Differs from recipe: ${formatParameter(definition, recipe!.parameters[key], batch.spike_versions)}` : null };
    });
    const column = step.method_code === 'SP-TIMS-COL';
    const notes = readCapsuleNotes(column ? readColumnNotes(record?.outcome_note ?? '').notes : record?.outcome_note ?? '');
    const dissolutionCode = stepCode({ method_code: step.method_code, step_name: step.method_name, minerals: [batch.fractions.find(fraction => fraction.id === fractionId)?.mineral ?? ''], parameters });
    const shorthand = step.method_code === 'SP-TIMS-DISS' ? `${dissolutionCode.label}: Total dissolution` : step.method_code === 'SP-TIMS-CHLOR' ? 'Z2: HCl conversion' : step.method_name;
    return { id: step.id, name: shorthand, method: step.method_name, fields,
      performedOn: record?.performed_on || record?.performed_at || notes.date || step.performed_on || null,
      scheduledOn: batch.schedule?.find(item => item.step_id === step.id)?.date ?? null,
      skipped: record?.skipped ?? false, hasRecord: !!record, outcome: record?.outcome ?? '',
      operator: record?.operator_name ?? '', notes: [column ? readColumnNotes(step.notes).notes : step.notes, notes.notes].filter(Boolean).join('\n'),
      comparison: recipe ? 'Compared with the recipe saved when this batch was created.' : candidates.length > 1 || (counts.get(step.method_code) ?? 0) > 1
        ? 'Recipe comparison unavailable: repeated method steps have no saved recipe-step link.' : 'No matching saved recipe values for this step.' };
  });
}
