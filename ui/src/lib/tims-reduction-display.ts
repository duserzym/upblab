import type { Acquisition, ReductionFraction, Revision, StoredNumber } from './tims-reduction-api';
export const unavailable = '–';
/** Exact stored text is reserved for tooltips and immutable document inspection. */
export const stored = (value: StoredNumber | undefined): string => value === null || value === undefined || value === '' ? unavailable : String(value);
interface Decimal { digits: string; exponent: number; negative: boolean }
function decimal(value: StoredNumber | undefined): Decimal | null {
  if (value === null || value === undefined || value === '' || !Number.isFinite(Number(value))) return null;
  const match = /^([+-]?)(\d+)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(String(value).trim());
  if (!match) return null;
  const fraction = match[3] ?? '', digits = (match[2] + fraction).replace(/^0+/, '') || '0';
  const exponent = Number(match[4] ?? 0) - fraction.length;
  if (!Number.isSafeInteger(exponent) || Math.abs(exponent) > 10000) return null;
  return { digits, exponent: digits === '0' ? 0 : exponent, negative: match[1] === '-' && digits !== '0' };
}
/** Decimal half-up display rounding, preserving carry and roundtrip input strings. */
function rounded(value: Decimal, place: number): string {
  if (value.digits === '0') return '0';
  const shift = value.exponent - place;
  if (shift >= 0) return value.digits + '0'.repeat(shift);
  const keep = value.digits.length + shift;
  const whole = keep > 0 ? value.digits.slice(0, keep) : '0';
  return keep >= 0 && value.digits[keep] >= '5' ? String(BigInt(whole) + 1n) : whole;
}
function renderDecimal(value: Decimal, place: number): string {
  const digits = rounded(value, place), sign = value.negative && /[1-9]/.test(digits) ? '-' : '';
  if (digits === '0' && place < -8) return `0.00e${place + 2}`;
  const order = digits.length - 1 + place;
  if (digits !== '0' && (place < -8 || order > 12 || order < -6)) {
    return `${sign}${digits[0]}${digits.length > 1 ? '.' + digits.slice(1) : ''}e${order >= 0 ? '+' : ''}${order}`;
  }
  const point = digits.length + place;
  return sign + (place >= 0 ? digits === '0' ? '0' : digits + '0'.repeat(place) : point > 0 ? digits.slice(0, point) + '.' + digits.slice(point) : '0.' + '0'.repeat(-point) + digits);
}
function significantPlace(value: Decimal, figures: number): number {
  let place = value.digits.length + value.exponent - figures;
  // A carry (0.09996 -> 0.100) changes the last significant decimal place.
  const count = rounded(value, place).length;
  place += Math.max(0, count - figures);
  return place;
}
export function formatTimsNumber(value: StoredNumber | undefined, figures = 6): string {
  const number = decimal(value); if (!number) return unavailable;
  if (number.digits === '0') return '0';
  return renderDecimal(number, significantPlace(number, figures)).replace(/(\.\d*?[1-9])0+(?=e|$)|\.0+(?=e|$)/, '$1');
}
export function formatTimsPair(value: StoredNumber | undefined, uncertainty: StoredNumber | undefined): string {
  const number = decimal(value), error = decimal(uncertainty);
  if (!number) return unavailable;
  if (!error || error.negative) return formatTimsNumber(value);
  if (error.digits === '0') return `${formatTimsNumber(value)} ± 0`;
  const place = significantPlace(error, 3);
  return `${renderDecimal(number, place)} ± ${renderDecimal(error, place)}`;
}
export function timsPairTitle(value: StoredNumber | undefined, uncertainty: StoredNumber | undefined, relative = false): string | undefined {
  if (!decimal(value)) return undefined;
  const error = decimal(uncertainty);
  return `${stored(value)}${error && !error.negative ? ` ± ${stored(uncertainty)}${relative ? '%' : ''}` : ' · uncertainty unavailable'}${relative ? '' : ' Ma'} · ${relative ? 'relative' : 'absolute'} 2σ (stored)`;
}
/** Relative percent errors keep their stored unit; no absolute error is derived. */
export function formatTimsRatio(value: StoredNumber | undefined, percent: StoredNumber | undefined): string {
  const number = decimal(value), error = decimal(percent);
  if (!number) return unavailable;
  const shown = formatTimsNumber(value);
  return !error || error.negative ? shown : `${shown} ± ${error.digits === '0' ? '0' : renderDecimal(error, significantPlace(error, 3))}%`;
}
export function formatTimsMetric(value: StoredNumber | undefined, kind: 'th_u' | 'pb_star_pbc' | 'pbc_pg'): string {
  const number = decimal(value); if (!number) return unavailable;
  const places = kind === 'pb_star_pbc' ? Number(value) > 100 ? 0 : 1 : 2;
  return renderDecimal(number, -places);
}
export function revisionState(revision: Revision | null | undefined): { text: string; tone: 'neutral' | 'warning' | 'success' } {
  if (!revision) return { text: 'None', tone: 'neutral' };
  if (typeof revision.is_current !== 'boolean' || typeof revision.ever_approved !== 'boolean') return { text: 'Refresh needed', tone: 'warning' };
  if (revision.is_current) return { text: 'Current', tone: 'success' };
  return revision.ever_approved ? { text: 'Earlier approved', tone: 'neutral' } : { text: 'Draft', tone: 'warning' };
}
export function overviewRevisions(current: Revision | null, latest: Revision | null): Revision[] {
  return current ? latest && latest.id !== current.id ? [current, latest] : [current] : latest ? [latest] : [];
}
export const personName = (name: string | null | undefined) => name?.trim() || 'Unknown person';
export const datePairs = [
  { label: '206Pb/238U', value: 'date68_ma', error: 'date68_2s_ma' },
  { label: '207Pb/235U', value: 'date75_ma', error: 'date75_2s_ma' },
  { label: '207Pb/206Pb', value: 'date76_ma', error: 'date76_2s_ma' },
] as const;
export function runChip(runs: Acquisition[], element: 'Pb' | 'U', truncated = false): string {
  const selected = runs.filter(run => run.element === element);
  const usable = selected.filter(run => run.state === 'usable').length;
  const aborted = selected.filter(run => run.state === 'aborted-or-empty').length;
  return `${element}: ${selected.length ? `${usable ? 'attached' : aborted ? 'aborted' : 'superseded'}${aborted && usable ? `, ${aborted} aborted` : ''}${selected.length > 1 ? `, ${selected.length - 1} rerun${selected.length > 2 ? 's' : ''}` : ''}` : 'none'}${truncated ? ' (partial)' : ''}`;
}
export function nextReduction(row: ReductionFraction): { label: string; app: 'filament' | 'idtims' } {
  if ([row.latest_ratio, row.latest_date].some(revision => revision && !revision.is_current && !revision.ever_approved)) return { label: 'Review draft', app: 'filament' };
  if (!row.runs.length) return { label: 'Attach runs', app: 'filament' };
  if (!row.current_ratio) return { label: 'Reduce in filament', app: 'filament' };
  return { label: 'Calculate dates', app: 'idtims' };
}
/** Compare raw canonical leaf spellings, including large integers and -0.0.
 * JSON.parse is used only for object keys; numeric payloads are never rounded. */
export function canonicalLeaves(text: string): Record<string, string> {
  let offset = 0;
  const leaves: Record<string, string> = {};
  function stringEnd() { const start = offset++; while (offset < text.length) { const char = text[offset++]; if (char === '\\') offset++; else if (char === '"') return text.slice(start, offset); } throw new Error('Invalid canonical JSON string.'); }
  function value(path: string) {
    while (/\s/.test(text[offset] ?? '') && offset < text.length) offset++;
    const start = offset, char = text[offset];
    if (char === '{' || char === '[') {
      const object = char === '{', end = object ? '}' : ']'; offset++;
      let index = 0;
      if (text[offset] === end) { offset++; leaves[path] = text.slice(start, offset); return; }
      while (offset < text.length) {
        const key = object ? JSON.parse(stringEnd()) as string : String(index++);
        if (object && text[offset++] !== ':') throw new Error('Invalid canonical JSON object.');
        value(`${path}/${key.replaceAll('~', '~0').replaceAll('/', '~1')}`);
        if (text[offset] === end) { offset++; return; }
        if (text[offset++] !== ',') throw new Error('Invalid canonical JSON separator.');
      }
      throw new Error('Incomplete canonical JSON.');
    }
    if (char === '"') stringEnd();
    else { while (offset < text.length && !/[,}\]\s]/.test(text[offset])) offset++; if (offset === start) throw new Error('Invalid canonical JSON value.'); }
    leaves[path] = text.slice(start, offset);
  }
  if (!text.startsWith('{')) throw new Error('A canonical document must be an object.');
  value(''); if (offset !== text.length) throw new Error('Unexpected canonical JSON suffix.');
  return leaves;
}
export function changedCanonical(before: string, after: string) {
  const left = canonicalLeaves(before), right = canonicalLeaves(after);
  return [...new Set([...Object.keys(left), ...Object.keys(right)])].sort().filter(key => left[key] !== right[key]).map(key => ({ key, before: left[key] ?? 'Not present', after: right[key] ?? 'Not present' }));
}
export function revisionDocuments(row: Revision): [string, string][] {
  return [['Ratios', row.canonical_row], ['Dates', row.canonical_results], ['Settings', row.settings_canonical_json]].filter((entry): entry is [string, string] => typeof entry[1] === 'string');
}
