import type { CompactVersion, SpikeSolution, SpikeSubfraction } from './tims-api';

// This registry citation key identifies the lab's reduction-sheet transcription.
// Version labels, solution names and display citations are not preference metadata.
function isLabSheet(version: CompactVersion, subfraction: SpikeSubfraction, lab: string): boolean {
  return !!lab && subfraction.lab_id === lab && version.status === 'current' && version.source === 'reduction_sheets';
}

/** Suggest only a unique current sheet calibration in the selected solution/scope. */
export function preferredSheetVersion(solution: SpikeSolution, lab: string, subfractionId?: string) {
  if (!solution.active || solution.lab_id && solution.lab_id !== lab) return null;
  let preferred: { subfraction: SpikeSubfraction; version: CompactVersion } | null = null;
  for (const subfraction of solution.subfractions) {
    if (subfractionId && subfraction.id !== subfractionId) continue;
    for (const version of subfraction.versions) {
      if (!isLabSheet(version, subfraction, lab)) continue;
      if (preferred) return null; // Multiple sheet versions/bottles still need a choice.
      preferred = { subfraction, version };
    }
  }
  return preferred;
}

/** Keep every option and its relative order, with current lab sheet values first. */
export function sheetFirstVersions(subfraction: SpikeSubfraction, lab: string): CompactVersion[] {
  return [...subfraction.versions].sort((a, b) => Number(isLabSheet(b, subfraction, lab)) - Number(isLabSheet(a, subfraction, lab)));
}
