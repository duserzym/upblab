import { CapsulePalette, capsulePalette, capsuleRampStyle, isCapsuleHue, type CapsuleColor, type CapsuleHue } from './tims-capsule-palette';
import type { LocalStore, Viewer } from './tims-picker-context';

export const capsuleColorsKey = (viewer: Viewer, lab: string) =>
  `tims.capsule-colors.${JSON.stringify([viewer.server.replace(/\/+$/, ''), viewer.account, lab])}`;
function browserStorage(): LocalStore | undefined { try { return globalThis.localStorage; } catch { return undefined; } }

/** Only IDs and palette names/slots are device-local. No lab metadata or API fields.
 * A null viewer (including view-as) never accesses another viewer's preferences. */
export class CapsuleColors {
  readonly palette: CapsulePalette;
  private overrides = new Map<string, CapsuleHue>();
  private key: string | null;
  private storage: LocalStore | undefined;
  persistent = true;
  constructor(viewer: Viewer | null, lab: string, storage = browserStorage()) {
    this.key = viewer?.server && viewer.account && lab ? capsuleColorsKey(viewer, lab) : null;
    this.storage = storage;
    const assignments: [string, number][] = [];
    if (this.key) {
      try {
        const saved = JSON.parse(storage?.getItem(this.key) ?? 'null');
        if (saved?.version === 1) {
          if (Array.isArray(saved.assignments)) for (const entry of saved.assignments) {
            if (Array.isArray(entry) && typeof entry[0] === 'string' && entry[0] && Number.isInteger(entry[1]) && entry[1] >= 0 && entry[1] < capsulePalette.length) assignments.push([entry[0], entry[1]]);
          }
          if (Array.isArray(saved.overrides)) for (const entry of saved.overrides) {
            if (Array.isArray(entry) && typeof entry[0] === 'string' && entry[0] && isCapsuleHue(entry[1])) this.overrides.set(entry[0], entry[1]);
          }
        }
        this.persistent = !!storage;
      } catch { this.persistent = false; }
    }
    this.palette = new CapsulePalette(assignments);
  }
  register(ids: string[]) {
    const before = this.palette.assignments().length;
    this.palette.register(ids);
    if (before !== this.palette.assignments().length) this.persist();
  }
  choice(id: string): CapsuleColor { return this.overrides.get(id) ?? 'automatic'; }
  get(id: string) { return capsulePalette.find(ramp => ramp.name === this.overrides.get(id)) ?? this.palette.get(id); }
  style(id: string) { return capsuleRampStyle(this.get(id)); }
  set(id: string, color: CapsuleColor) {
    if (!this.key || !id || color !== 'automatic' && !isCapsuleHue(color)) return;
    this.register([id]);
    if (color === 'automatic') this.overrides.delete(id); else this.overrides.set(id, color);
    this.persist();
  }
  private persist() {
    if (!this.key) return;
    try {
      if (!this.storage) { this.persistent = false; return; }
      this.storage.setItem(this.key, JSON.stringify({ version: 1, assignments: this.palette.assignments(), overrides: [...this.overrides] }));
      this.persistent = true;
    } catch { this.persistent = false; }
  }
}
