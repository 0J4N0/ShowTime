import { createDomain, createMemoryStore, fakePlaces, fixedClock, type Termin } from '../src/domain';
import { demoSeed } from '../src/demo/seed';

/** A fresh domain on the demo data, acting as Lena (m1) unless switched with as(). */
export function boot(today = '2026-11-28') {
  const state = { me: 'm1' };
  const d = createDomain({ store: createMemoryStore(demoSeed()), clock: fixedClock(today), actor: () => state.me, places: fakePlaces });
  const E = (id: string): Termin => { const e = d.store.event(id); if (!e) throw new Error(`no event ${id}`); return e; };
  const opt = (id: string, i = 0) => E(id).dates[i];
  return { ...d, E, opt, as: (id: string) => { state.me = id; } };
}

/** Unwraps a command result, failing the test if it returned errors. */
export function ok<T>(r: T): Exclude<T, { errors: unknown }> {
  if (r && typeof r === 'object' && 'errors' in r) throw new Error('unexpected errors: ' + JSON.stringify((r as { errors: unknown }).errors));
  return r as Exclude<T, { errors: unknown }>;
}
