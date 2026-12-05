import { referenceBand } from './chart-colors';
import { viewerRead, viewerSave } from './viewer-settings.svelte';

/** Shared by all concordia viewers, scoped by the existing account/server store. */
export const concordiaColourKey = 'concordia-uncertainty-colour';
export const concordiaColours = [
  { name: 'Default', value: referenceBand },
  { name: 'Blue', value: '#4477aa' },
  { name: 'Rose', value: '#cc6677' },
  { name: 'Purple', value: '#aa4499' },
  { name: 'Amber', value: '#bb8800' },
  { name: 'Teal', value: '#009988' },
] as const;

export function validConcordiaColour(value: unknown): value is string {
  return typeof value === 'string' && (value === referenceBand || /^#[0-9a-f]{6}$/i.test(value));
}

export function readConcordiaColour(stored: string | undefined): string {
  try {
    const value = JSON.parse(stored ?? 'null');
    return value?.version === 1 && validConcordiaColour(value.colour) ? value.colour.toLowerCase() : referenceBand;
  } catch { return referenceBand; }
}

export const concordiaColour = () => readConcordiaColour(viewerRead(concordiaColourKey));
export function saveConcordiaColour(colour: string) {
  if (!validConcordiaColour(colour)) return;
  return viewerSave(concordiaColourKey, JSON.stringify({ version: 1, colour: colour.toLowerCase() }));
}
export const resetConcordiaColour = () => saveConcordiaColour(referenceBand);
