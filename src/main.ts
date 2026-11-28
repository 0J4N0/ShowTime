import './styles.css';
import { createDomain, createMemoryStore, fixedClock, livePlaces } from './domain';
import { demoSeed } from './demo/seed';
import { startApp } from './ui/app.js';

/* Mockup wiring: in-memory store with demo data, pinned to the day the demo data was written for.
   The real app swaps in the Supabase store and realClock() here; nothing else changes. */
const state: { me: string; loginEmail: string } = { me: 'm1', loginEmail: 'lena@example.de' };
let app: { refresh(): void } | undefined;
const domain = createDomain({
  store: createMemoryStore(demoSeed()),
  clock: fixedClock('2026-11-28'),
  actor: () => state.me,
  places: livePlaces,
  onPlacesChange: () => app?.refresh(),
});
app = startApp(domain, state);

/* Offline support and Home Screen install. Only in the built app, so the dev server never serves stale files. */
if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
