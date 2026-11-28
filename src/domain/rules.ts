import type { Clock, DateOption, Iso, Termin, TerminRecord } from './types';

/* Pure rules on a Termin. "today" is always passed in. */
export const liveDates = (e: TerminRecord): DateOption[] => e.status === 'confirmed' ? e.dates.filter(d => d.id === e.confirmedDateId) : e.dates;
export const sortDate = (e: TerminRecord): Iso => liveDates(e).map(d => d.date).sort()[0] || '9999-12-31';
export const isPastOn = (e: TerminRecord, today: Iso): boolean => liveDates(e).every(d => d.date < today);
export const isLateOn = (e: TerminRecord, today: Iso): boolean => !!e.deadline && today > e.deadline;
export const isEmail = (s: string | undefined): boolean => /^\S+@\S+\.\S+$/.test((s || '').trim());
export const optionOf = (e: Termin, id: string | null | undefined): DateOption | undefined => e.dates.find(d => d.id === id);
export const LBL = { yes: 'Ja', no: 'Nein', pending: 'Offen', blocked: 'Blockiert' } as const;

/** Deep copy of plain data (all store data is JSON-shaped). */
export const clone = <T>(x: T): T => (globalThis.structuredClone ? globalThis.structuredClone(x) : JSON.parse(JSON.stringify(x)));

/* ───────── Clock seam ─────────
   Two adapters: fixedClock (demo data + tests) and realClock (the real app). */
export const fixedClock = (iso: Iso, start = `${iso}T09:12:00Z`): Clock => {
  let t = Date.parse(start);
  return { today: () => iso, now: () => { t += 4 * 60000; return new Date(t).toISOString(); } };
};
export const realClock = (): Clock => ({ today: () => new Date().toLocaleDateString('sv-SE'), now: () => new Date().toISOString() });

export const noAccess = (): never => { throw new Error('Keine Berechtigung'); };
export const guard = (ok: unknown): void => { if (!ok) noAccess(); };
