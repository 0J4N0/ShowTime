import type { Format } from './dates';
import { LBL } from './rules';
import type { HistoryEntry, HistoryEvent, Notice, OptionChange } from './types';

/* ───────── History ─────────
   Typed Verlauf entries; the only place that turns them into German. */
export function createHistory(fmt: Format) {
  const fd = (iso?: string) => iso ? fmt.shortDate(iso) : '–';
  const tags = (h: { added: string[]; removed: string[] }) => [...h.added.map(n => '+' + n), ...h.removed.map(n => '−' + n)].join(', ');
  const parts = (p: OptionChange[]) => p.map(x => x.field === 'date' ? `Datum ${fd(x.from)} → ${fd(x.to)}` : `${x.field === 'start' ? 'Beginn' : 'Ende'} ${x.from || '–'} → ${x.to || '–'}`).join(', ');

  function describe(h: HistoryEntry | HistoryEvent): string {
    switch (h.kind) {
      case 'created': return 'hat den Termin als Entwurf angelegt';
      case 'answered': return `hat für ${fmt.medDate(h.date)} mit „${LBL[h.value]}“ geantwortet`;
      case 'confirmed': return `hat ${fmt.medDate(h.date)} bestätigt`;
      case 'moved': return `hat den bestätigten Termin von ${fmt.medDate(h.from)} auf ${fmt.medDate(h.to)} verschoben`;
      case 'toDraft': return h.newOption ? 'hat den Termin wegen neuer Option zurück auf Entwurf gesetzt' : 'hat den Termin zurück auf Entwurf gesetzt';
      case 'cancelled': return 'hat den Termin abgesagt';
      case 'restored': return 'hat den Termin wiederhergestellt';
      case 'optionAdded': return `hat die Option ${fmt.medDate(h.date)} hinzugefügt`;
      case 'optionRemoved': return `hat die Option ${fmt.medDate(h.date)} entfernt`;
      case 'optionChanged': return `hat ${fmt.medDate(h.date)} geändert: ${parts(h.parts)}`;
      case 'fileAdded': return `hat „${h.name}“ hochgeladen`;
      case 'guestInvited': return `hat ${h.name ?? 'einen Gast'} als Gast eingeladen`;
      case 'guestRemoved': return `hat ${h.name} ausgeladen`;
      case 'detailsChanged': return `hat Show-Details geändert: ${tags(h)}`;
      case 'blockerDecision': return h.keep ? `bleibt trotz Blocker für ${fmt.medDate(h.date)} dabei` : `hat für ${fmt.medDate(h.date)} wegen eines Blockers abgesagt`;
      case 'changed': switch (h.field) {
        case 'title': return `hat Titel geändert: „${h.from || '–'}“ → „${h.to || '–'}“`;
        case 'deadline': return `hat die Antwortfrist geändert: ${fd(h.from)} → ${fd(h.to)}`;
        case 'confirmBy': return `hat die Venue-Zusage-Frist geändert: ${fd(h.from)} → ${fd(h.to)}`;
        case 'notes': return 'hat die Notizen bearbeitet';
        case 'pointPerson': return `hat die Ansprechperson von ${h.from} zu ${h.to} geändert`;
        case 'group': return `hat die Gruppe zu ${h.to} geändert`;
        case 'venue': return `hat die Venue geändert: „${h.from || '–'}“ → „${h.to || '–'}“`;
      }
    }
  }
  /* Short "Neu: …" reason for an unread Termin. */
  function reason(h: Notice): string {
    switch (h.kind) {
      case 'confirmed': return `Bestätigt: ${fmt.medDate(h.date)}`;
      case 'moved': return `Verschoben: ${fmt.shortDate(h.from)} → ${fmt.shortDate(h.to)}`;
      case 'cancelled': return 'Termin abgesagt';
      case 'restored': return 'Termin wiederhergestellt';
      case 'optionAdded': return `Neue Option: ${fmt.shortDate(h.date)}`;
      case 'optionRemoved': return 'Option entfernt';
      case 'optionChanged': { const p = h.parts.find(x => x.field === 'date'); return p ? `Datum geändert: ${fd(p.from)} → ${fd(p.to)}` : `Zeiten am ${fmt.shortDate(h.date)} geändert`; }
      case 'changed': return h.field === 'venue' ? `Venue geändert: ${h.to || 'offen'}` : '';
      case 'detailsChanged': return `Show geändert: ${tags(h)}`;
      case 'guestInvited': return 'Einladung';
      case 'autoBlocked': return h.cause === 'show' ? 'Abgesagt wegen anderem Auftritt' : 'Wegen Blocker abgesagt';
      default: return ''; // 'created': the Entwurf label already says it
    }
  }
  return { describe, reason, reasons: (notices: Notice[] | null) => [...new Set((notices || []).map(reason).filter(Boolean))].join(', ') };
}
export type History = ReturnType<typeof createHistory>;
