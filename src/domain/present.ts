import type { Availability, Clash, Counts } from './availability';
import { addDays, daysBetween, type Format } from './dates';
import { isLateOn, isPastOn } from './rules';
import type { Store } from './store';
import type { Clock, DateOption, Id, Termin, Venue } from './types';

export type Phase = 'cancelled' | 'past' | 'draft' | 'confirmed';

/* ───────── Present ─────────
   Everything a screen shows about a Termin for a viewer. Views only lay this out.
   German text lives here and in History. */
export function createPresent({ store, availability, clock, fmt }: { store: Store; availability: Availability; clock: Clock; fmt: Format }) {
  const today = () => clock.today();
  const isPast = (e: Termin) => isPastOn(e, today());
  const phase = (e: Termin): Phase => e.status === 'cancelled' ? 'cancelled' : isPast(e) ? 'past' : e.status === 'draft' ? 'draft' : 'confirmed';
  const LABEL: Record<Phase, [string, string]> = { cancelled: ['cancelled', 'Abgesagt'], past: ['past', 'Vergangen'], draft: ['draft', 'Entwurf'], confirmed: ['conf', 'Bestätigt'] };
  return {
    isPast, phase,
    isUpcoming: (e: Termin) => e.status !== 'cancelled' && !isPast(e),
    isLate: (e: Termin) => isLateOn(e, today()),
    label: (e: Termin) => LABEL[phase(e)],
    ticketClass: (e: Termin) => LABEL[phase(e)][0],
    /** Deadline box on the Termin page: lines (may contain <b>) and whether it needs attention. */
    deadlines(e: Termin, viewer: Id): { lines: string[]; warn: boolean } | null {
      if (isPast(e) || e.status === 'cancelled') return null;
      const lines: string[] = []; let warn = false;
      if (e.deadline && availability.needsAnswer(e, viewer)) {
        if (isLateOn(e, today())) { warn = true; lines.push(`Antwortfrist vorbei (${fmt.shortDate(e.deadline)})`); }
        else lines.push(`Antwort bis <b>${fmt.medDate(e.deadline)}</b>`);
      }
      if (e.status === 'draft' && e.confirmBy) { if (e.confirmBy <= addDays(today(), 7)) warn = true; lines.push(`Venue-Zusage bis <b>${fmt.medDate(e.confirmBy)}</b>`); }
      return lines.length ? { lines, warn } : null;
    },
    /** Note under an Option for the viewer: why it's blocked, or what a "Ja" collides with. */
    optionNote(e: Termin, d: DateOption, viewer: Id): { warn: boolean; text: string } | null {
      const r = store.answer(e.id, d.id, viewer), c = availability.conflict(e, d, viewer);
      if (!r && c) return { warn: false, text: c.kind === 'show' ? `Automatisch abgesagt: du spielst „${c.show.title}“` : `Automatisch abgesagt: ${c.reason}` };
      if (r === 'yes' && d.date >= today()) {
        const cl = availability.clashes(e, d, viewer);
        if (cl.length) return { warn: true, text: cl.map(x => x.kind === 'blocker' ? `Blocker: „${x.reason}“` : `Am selben Tag zugesagt: „${x.show.title}“`).join('\n') };
      }
      return null;
    },
    /** Short reason next to a blocked person (only shown to people who may see blockers). */
    blockedReason: (e: Termin, d: DateOption, person: Id) => { const c = availability.conflict(e, d, person); return c ? (c.kind === 'show' ? 'anderer Auftritt' : c.reason) : ''; },
    clashDialog: (d: DateOption, clashes: Clash[]) => ({
      title: `${fmt.medDate(d.date)}: trotzdem Ja?`,
      msg: clashes.map(x => x.kind === 'blocker' ? `Du hast einen Blocker: „${x.reason}“.` : `Du hast schon bei „${x.show.title}“ zugesagt${x.confirmed ? ' (bestätigt)' : ''}.`).join(' '),
    }),
    summary: (c: Counts) => `${c.yes} Ja, ${c.no + c.blocked} Nein, ${c.pending} offen`,
    /** Forecasts are shown for Options 0–7 days away with a venue address and a start time. */
    forecastSlot(e: Termin, d: DateOption | undefined): [Venue, DateOption] | null {
      const v = store.venue(e.venueId); if (!v || !v.address || !d || !d.start || e.status === 'cancelled') return null;
      const n = daysBetween(today(), d.date);
      return n >= 0 && n <= 7 ? [v, d] : null;
    },
  };
}
export type Present = ReturnType<typeof createPresent>;
