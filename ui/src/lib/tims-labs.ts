/** Membership is distinct from TIMS access. Older servers omit can_edit. */
export interface LabRight { id: string; my_role?: 'owner' | 'member' | null; can_edit?: boolean }
export interface TimsLab extends LabRight { name?: string; handle?: string }
export const labCanEdit = (lab: LabRight) => lab.can_edit === undefined ? !!lab.my_role : lab.can_edit;
export const uploadLabs = <T extends LabRight>(labs: T[], superuser = false): T[] => labs.filter(lab => superuser || labCanEdit(lab));
export const chooseTimsLab = (labs: LabRight[], saved = '') => labs.find(lab => lab.id === saved)?.id ?? labs[0]?.id ?? '';

/** Identity publishes every fresh lab answer, including Home and upload reads. */
export const labRightsFeed: { sequence: number; forbidden?: (refresh: boolean) => void; receive?: (items: LabRight[], replace: boolean, sequence: number) => void } = { sequence: 0 };
