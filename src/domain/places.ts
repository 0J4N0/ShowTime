import type { DateOption, Iso, Place, Venue } from './types';

/* ───────── Places ─────────
   Address suggestions and weather behind one network seam. Adapters: livePlaces (Photon + Open-Meteo,
   free, no key) and fakePlaces (tests). Views only read cached forecasts; prefetch() runs after a render. */
/** A picked suggestion carries its map position, so nothing has to be looked up again later. */
export interface PlaceSuggestion { name: string; address: string; place: Place | null }
export interface Coords { lat: number; lon: number }
export interface RawHour { code: number; temp: number; rain: number }
export interface Forecast { icon: string; text: string; temp: number; rain: number }
export interface PlacesAdapter {
  search(text: string, signal?: AbortSignal): Promise<PlaceSuggestion[]>;
  geocode(address: string): Promise<Coords | null>;
  hour(at: Coords, date: Iso, hour: string): Promise<RawHour | null>;
}

const WMO = (c: number): [string, string] => c === 0 ? ['☀️', 'Klar'] : c <= 2 ? ['🌤️', 'Heiter'] : c === 3 ? ['☁️', 'Bewölkt'] : c <= 48 ? ['🌫️', 'Nebel'] : c <= 57 ? ['🌦️', 'Niesel'] : c <= 67 ? ['🌧️', 'Regen'] : c <= 77 ? ['🌨️', 'Schnee'] : c <= 82 ? ['🌦️', 'Schauer'] : c <= 86 ? ['🌨️', 'Schneeschauer'] : ['⛈️', 'Gewitter'];

interface PhotonFeature { properties: Record<string, string | undefined>; geometry: { coordinates: [number, number] } }
export const livePlaces: PlacesAdapter = {
  async search(text, signal) {
    const fmt = (p: PhotonFeature['properties']) => [[p.street, p.housenumber].filter(Boolean).join(' '), [p.postcode, p.city].filter(Boolean).join(' ')].filter(Boolean).join(', ');
    const res = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(text)}&lang=de&limit=6&lat=51.1&lon=10.4`, { signal });
    return ((await res.json()).features as PhotonFeature[]).map(f => {
      const p = f.properties, address = fmt(p);
      return { name: p.name || '', address, place: { lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], address,
        street: [p.street, p.housenumber].filter(Boolean).join(' ') || undefined, postcode: p.postcode, city: p.city } };
    });
  },
  async geocode(address) {
    const f = ((await (await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(address)}&limit=1&lang=de`)).json()).features as PhotonFeature[])[0];
    return f ? { lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] } : null;
  },
  async hour({ lat, lon }, date, hour) {
    const h = (await (await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=temperature_2m,precipitation_probability,weather_code&timezone=Europe%2FBerlin&start_date=${date}&end_date=${date}`)).json()).hourly;
    const i = h ? (h.time as string[]).indexOf(`${date}T${hour}:00`) : -1;
    return i < 0 ? null : { code: h.weather_code[i], temp: h.temperature_2m[i], rain: h.precipitation_probability[i] ?? 0 };
  },
};
export const fakePlaces: PlacesAdapter = {
  search: async text => [{ name: text, address: 'Teststraße 1, 50667 Köln', place: { lat: 50.94, lon: 6.96, address: 'Teststraße 1, 50667 Köln', street: 'Teststraße 1', postcode: '50667', city: 'Köln' } }],
  geocode: async () => ({ lat: 50.94, lon: 6.96 }),
  hour: async () => ({ code: 3, temp: 5, rain: 20 }),
};

export function createPlaces(adapter: PlacesAdapter, onChange: () => void) {
  const coords: Record<string, Coords | null> = {}, forecasts: Record<string, Forecast | null> = {}, inFlight = new Set<string>();
  const key = (v: Venue, d: DateOption) => `${v.id}|${v.address}|${d.date}|${d.start}`;
  return {
    suggest: (text: string, signal?: AbortSignal) => adapter.search(text, signal).then(list => {
      const seen = new Set<string>();
      return list.filter(x => x.address && !seen.has(x.name + x.address) && seen.add(x.name + x.address)).slice(0, 5);
    }),
    /** Cached forecast or null. Never fetches. */
    forecast: (v: Venue, d: DateOption): Forecast | null => forecasts[key(v, d)] || null,
    /** Loads what isn't cached yet, then calls onChange once. */
    async prefetch(slots: [Venue, DateOption][]) {
      let changed = false;
      await Promise.all(slots.map(async ([v, d]) => {
        const k = key(v, d); if (k in forecasts || inFlight.has(k)) return;
        inFlight.add(k);
        try {
          // a saved position wins; only addresses typed by hand are looked up
          const ck = `${v.id}|${v.address}`;
          if (!(ck in coords)) coords[ck] = v.place ? { lat: v.place.lat, lon: v.place.lon } : await adapter.geocode(v.address);
          const at = coords[ck];
          const raw = at ? await adapter.hour(at, d.date, d.start.slice(0, 2)) : null;
          forecasts[k] = raw ? (() => { const [icon, text] = WMO(raw.code); return { icon, text, temp: Math.round(raw.temp), rain: raw.rain }; })() : null;
          changed ||= !!forecasts[k];
        } catch { forecasts[k] = null; } finally { inFlight.delete(k); }
      }));
      if (changed) onChange();
    },
  };
}
export type Places = ReturnType<typeof createPlaces>;
