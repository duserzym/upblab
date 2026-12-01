/** Equal-luminance ramps: every active level clears 3:1 against the empty cell
 * and opaque plot surface in either theme. Counts and names never rely on hue.
 * Hues identify catalog records, not scientific values. */
export const capsulePalette = [
  { name: 'blue', light: ['#4079c9', '#3165ae', '#264e85', '#1a355b'], dark: ['#6090d2', '#88acde', '#afc7e9', '#d5e2f3'] },
  { name: 'teal', light: ['#26876f', '#20715d', '#195747', '#113b31'], dark: ['#2d9f83', '#36be9c', '#72d7be', '#b8ebde'] },
  { name: 'green', light: ['#2f8a27', '#287421', '#1e5919', '#153d11'], dark: ['#38a22e', '#42c237', '#82d97a', '#c0ecbc'] },
  { name: 'ochre', light: ['#827b25', '#6d671f', '#544f18', '#393610'], dark: ['#99902b', '#b7ac34', '#d2c85f', '#e8e3ad'] },
  { name: 'orange', light: ['#b06632', '#93562a', '#714220', '#4d2d16'], dark: ['#ca7b42', '#d89d74', '#e5bea2', '#f1ddcf'] },
  { name: 'rose', light: ['#cd4d58', '#b8343f', '#8e2831', '#621c21'], dark: ['#d66f77', '#e1959c', '#ebb9bd', '#f5dbdd'] },
  { name: 'magenta', light: ['#c941a7', '#ad318e', '#85266d', '#5c1a4b'], dark: ['#d466b8', '#e090cc', '#eab5dd', '#f4d9ed'] },
  { name: 'violet', light: ['#975dd1', '#8541c9', '#682ea2', '#471f6f'], dark: ['#a979d9', '#bf9be3', '#d4bcec', '#e9dcf5'] },
  { name: 'cyan', light: ['#2a8395', '#236e7d', '#1b5560', '#123a41'], dark: ['#319aaf', '#4db7cd', '#8bd0de', '#c3e7ee'] },
  { name: 'indigo', light: ['#6d6dd6', '#5555cf', '#3737c3', '#262686'], dark: ['#8585dd', '#a4a4e5', '#c2c2ee', '#dfdff6'] },
] as const;

/** A catalog-scoped registry. Resolve collisions once, then retain assignments
 * through paging, reordering, reloads and edits. Sorted initial IDs make the
 * same first page deterministic; persist assignments to survive page regrouping. */
export class CapsulePalette {
  private slots: Map<string, number>;
  constructor(assignments: [string, number][] = []) { this.slots = new Map(assignments); }
  assignments() { return [...this.slots.entries()]; }
  register(ids: string[]) {
    const used = new Set(this.slots.values());
    for (const id of [...new Set(ids)].sort()) {
      if (this.slots.has(id)) continue;
      let hash = 2166136261;
      for (let i = 0; i < id.length; i++) hash = Math.imul(hash ^ id.charCodeAt(i), 16777619);
      const preferred = (hash >>> 0) % capsulePalette.length;
      let slot = preferred;
      for (let i = 0; i < capsulePalette.length; i++) {
        slot = (preferred + i) % capsulePalette.length;
        if (!used.has(slot)) break;
      }
      const assigned = used.size < capsulePalette.length ? slot : preferred;
      this.slots.set(id, assigned); used.add(assigned);
    }
  }
  get(id: string) { return capsulePalette[this.slots.get(id) ?? 0]; }
  style(id: string) { return capsuleRampStyle(this.get(id)); }
}

export type CapsuleHue = typeof capsulePalette[number]['name'];
export type CapsuleColor = CapsuleHue | 'automatic';
export const isCapsuleHue = (value: unknown): value is CapsuleHue => capsulePalette.some(ramp => ramp.name === value);
export const capsuleRampStyle = (ramp: typeof capsulePalette[number]) =>
  [...ramp.light.map((color, i) => `--set-light-${i + 1}:${color}`),
    ...ramp.dark.map((color, i) => `--set-dark-${i + 1}:${color}`)].join(';');

/** API pages and successful writes can overlap. An ID identifies one record;
 * retain its latest representation, including when a server repeats an ID. */
export const uniqueRecords = <T extends { id: string }>(rows: T[]): T[] => [...new Map(rows.map(row => [row.id, row])).values()];
