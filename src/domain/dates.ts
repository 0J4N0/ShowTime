import type { Iso } from './types';

/** Noon UTC of a calendar day, so time zones never shift the date. */
export const D = (iso: Iso): Date => new Date(iso + 'T12:00:00Z');
export const addDays = (iso: Iso, n: number): Iso => { const d = D(iso); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const daysBetween = (from: Iso, to: Iso): number => Math.round((D(to).getTime() - D(from).getTime()) / 864e5);

const F = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('de-DE', { timeZone: 'UTC', ...o });
const fWd = F({ weekday: 'short' }), fMo = F({ month: 'short' }),
  fLong = F({ weekday: 'long', day: 'numeric', month: 'long' }), fLongY = F({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
  fMed = F({ weekday: 'short', day: 'numeric', month: 'short' }), fMedY = F({ weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }),
  fShort = F({ day: 'numeric', month: 'short' }), fMonthY = F({ month: 'long', year: 'numeric' }),
  fStamp = F({ day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** German date formatting. The year is left out when it's the current one (asked from the clock). */
export function createFormat(today: () => Iso) {
  const sameYear = (iso: Iso) => iso.slice(0, 4) === today().slice(0, 4);
  const medDate = (iso: Iso) => (sameYear(iso) ? fMed : fMedY).format(D(iso));
  const shortDate = (iso: Iso) => fShort.format(D(iso));
  return {
    wd: (iso: Iso) => fWd.format(D(iso)).replace('.', ''),
    dayNum: (iso: Iso) => D(iso).getUTCDate(),
    mo: (iso: Iso) => fMo.format(D(iso)).replace('.', ''),
    longDate: (iso: Iso) => (sameYear(iso) ? fLong : fLongY).format(D(iso)),
    medDate, shortDate,
    monthYear: (d: Date) => fMonthY.format(d),
    range: (a: Iso, b: Iso) => a === b ? medDate(a) : `${shortDate(a)} – ${shortDate(b)}${sameYear(b) ? '' : ' ' + b.slice(0, 4)}`,
    stamp: (ts: string) => fStamp.format(new Date(ts)),
    fileSize: (n: number) => n >= 1e6
      ? new Intl.NumberFormat('de-DE', { style: 'unit', unit: 'megabyte', maximumFractionDigits: 1 }).format(n / 1e6)
      : new Intl.NumberFormat('de-DE', { style: 'unit', unit: 'kilobyte', maximumFractionDigits: 0 }).format(n / 1e3),
  };
}
export type Format = ReturnType<typeof createFormat>;
