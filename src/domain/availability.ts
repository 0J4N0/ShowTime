import type { Access } from './access';
import { addDays } from './dates';
import { isPastOn, liveDates } from './rules';
import type { Store } from './store';
import type { AvailabilityState, Blocker, Clock, DateOption, Id, Iso, Termin } from './types';

export interface DayLedger {
  blocker: Blocker | null;
  yes: { e: Termin; d: DateOption; confirmed: boolean }[];
  open: { e: Termin; d: DateOption }[];
}
export type Conflict = { kind: 'blocker'; reason: string } | { kind: 'show'; show: Termin; reason: string };
export type Clash = { kind: 'blocker'; reason: string } | { kind: 'show'; show: Termin; confirmed: boolean };
export interface Counts { yes: number; no: number; pending: number; blocked: number; total: number; by: Record<AvailabilityState, Id[]> }

/* ───────── Availability ─────────
   One question answered in one place: what is this person committed to on this day?
   Blocked state, Clash, same-day flags and the Blocker preview all ask the day ledger. Nothing automatic is stored. */
export function createAvailability(store: Store, access: Access, clock: Clock) {
  /* blocker: their Blocker covering the day; yes: Options they said "Ja" to; open: future Options still to answer. */
  function day(mid: Id, iso: Iso, events: Termin[] = store.events()): DayLedger {
    const blocker = store.blockers().find(b => b.memberId === mid && b.from <= iso && iso <= b.to) || null;
    const yes: DayLedger['yes'] = [], open: DayLedger['open'] = [];
    events.forEach(e => {
      if (e.status === 'cancelled' || !access.isParticipant(e, mid)) return;
      liveDates(e).forEach(d => {
        if (d.date !== iso) return;
        const a = store.answer(e.id, d.id, mid);
        if (a === 'yes') yes.push({ e, d, confirmed: e.status === 'confirmed' });
        else if (!a && iso >= clock.today()) open.push({ e, d });
      });
    });
    return { blocker, yes, open };
  }
  /* Why a person can't play an Option without having answered: own Blocker, or "Ja" to another confirmed Auftritt. */
  function conflict(e: Termin, d: DateOption, mid: Id): Conflict | null {
    const m = store.member(mid); if (!m || m.removed) return null;
    const L = day(mid, d.date);
    if (L.blocker) return { kind: 'blocker', reason: L.blocker.reason };
    const show = L.yes.find(x => x.confirmed && x.e.id !== e.id);
    return show ? { kind: 'show', show: show.e, reason: show.e.title } : null;
  }
  const state = (e: Termin, d: DateOption, mid: Id): AvailabilityState => store.answer(e.id, d.id, mid) || (conflict(e, d, mid) ? 'blocked' : 'pending');

  return {
    day, conflict, state,
    blockerOf: (mid: Id, iso: Iso) => day(mid, iso, []).blocker,
    /* A person's upcoming Blocker (callers check Access 'blockers.see' first). */
    blockersOf: (mid: Id) => store.blockers().filter(b => b.memberId === mid && b.to >= clock.today()).sort((a, b) => a.from.localeCompare(b.from)),
    counts(e: Termin, d: DateOption): Counts {
      const c: Counts = { yes: 0, no: 0, pending: 0, blocked: 0, total: 0, by: { yes: [], no: [], pending: [], blocked: [] } };
      const ps = access.participants(e);
      ps.forEach(m => { const s = state(e, d, m.id); c[s]++; c.by[s].push(m.id); });
      c.total = ps.length || 1; return c;
    },
    needsAnswer: (e: Termin, mid: Id) => e.status !== 'cancelled' && !isPastOn(e, clock.today()) && access.can(mid, 'event.see', e) && access.isParticipant(e, mid)
      && liveDates(e).some(d => d.date >= clock.today() && !store.answer(e.id, d.id, mid) && !conflict(e, d, mid)),
    /* What saying "Ja" collides with: own Blocker, or a "Ja" to another Termin that day (confirmed or draft). */
    clashes(e: Termin, d: DateOption, mid: Id): Clash[] {
      const L = day(mid, d.date);
      return [...(L.blocker ? [{ kind: 'blocker' as const, reason: L.blocker.reason }] : []),
        ...L.yes.filter(x => x.e.id !== e.id).map(x => ({ kind: 'show' as const, show: x.e, confirmed: x.confirmed }))];
    },
    /* Day ledgers from..to (future days only): what a new Blocker would touch. */
    range(mid: Id, from: Iso, to: Iso) {
      const out: (DayLedger & { iso: Iso })[] = [], events = store.events();
      for (let iso = from < clock.today() ? clock.today() : from; iso <= to; iso = addDays(iso, 1)) out.push({ iso, ...day(mid, iso, events) });
      return out;
    },
  };
}
export type Availability = ReturnType<typeof createAvailability>;
