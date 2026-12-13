import './styles.css';
import { createClient } from '@supabase/supabase-js';
import { createDomain, createMemoryStore, fixedClock, livePlaces, realClock, type FilesAdapter, type Store } from './domain';
import { demoSeed } from './demo/seed';
import { startApp } from './ui/app.js';
import { createAuth, createDevice, createSupabaseFiles, createSupabaseStore, loadSeed } from './backend/supabase';
import { SUPABASE_KEY, SUPABASE_URL, VAPID_PUBLIC_KEY } from './config';

/* Two ways to run:
   - real app (default): Supabase login and data
   - demo (?demo): in-memory demo data pinned to the day it was written for, any code logs in */
type State = { me: string; loginEmail: string; loggedIn?: boolean; auth?: ReturnType<typeof createAuth>; device?: ReturnType<typeof createDevice>; demo?: boolean; notice?: string };
let app: { refresh(): void; toast(msg: string): void } | undefined;

function boot(store: Store, state: State, clock = realClock(), files?: FilesAdapter) {
  const domain = createDomain({ store, clock, actor: () => state.me, places: livePlaces, onPlacesChange: () => app?.refresh(), files });
  app = startApp(domain, state);
  return domain;
}

const emptySeed = () => ({ members: [], groups: [], venues: [], details: [], blockers: [], events: [], history: [], eventGuests: [], answers: {}, unread: {} });

function failed(retry: () => void) {
  document.getElementById('main')!.innerHTML = `<div class="login"><h1>Showtime</h1>
    <p class="hint">Keine Verbindung zum Server. Prüfe dein Internet und versuche es nochmal.</p>
    <button class="btn primary block" type="button" id="retry">Nochmal versuchen</button></div>`;
  document.getElementById('retry')!.addEventListener('click', retry, { once: true });
}

async function startReal() {
  const db = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, detectSessionInUrl: true, flowType: 'implicit' } });
  const auth = createAuth(db);
  const state: State = { me: '', loginEmail: '', auth };
  const { data: { session } } = await db.auth.getSession();
  if (!session) { boot(createMemoryStore(emptySeed()), state); return; }

  let seed;
  try { seed = await loadSeed(db); } catch { failed(startReal); return; }
  const email = (session.user.email || '').toLowerCase();
  const me = seed.members.find(m => m.email === email && !m.removed);
  if (!me) {
    await auth.signOut();
    boot(createMemoryStore(emptySeed()), { ...state, notice: 'Diese E-Mail ist nicht (mehr) freigeschaltet.' });
    return;
  }

  let reloading = false;
  const reload = async () => {
    if (reloading) return; reloading = true;
    try { await store.idle(); store.replace(await loadSeed(db)); app?.refresh(); } catch { /* next change or focus tries again */ } finally { reloading = false; }
  };
  const store = createSupabaseStore(db, seed, () => { app?.toast('Nicht gespeichert, Daten werden neu geladen'); reload(); });
  Object.assign(state, { me: me.id, loginEmail: email, loggedIn: true, device: createDevice(db, me.id, VAPID_PUBLIC_KEY, SUPABASE_URL) });
  boot(store, state, realClock(), createSupabaseFiles(db));
  if (me.invited) store.updateMember(me.id, { invited: false });

  // Changes by others arrive live; coming back to the app also reloads.
  let timer: ReturnType<typeof setTimeout> | undefined;
  db.channel('showtime').on('postgres_changes', { event: '*', schema: 'public' }, () => { clearTimeout(timer); timer = setTimeout(reload, 400); }).subscribe();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reload(); });
}

if (new URLSearchParams(location.search).has('demo')) {
  boot(createMemoryStore(demoSeed()), { me: 'm1', loginEmail: 'lena@example.de', demo: true }, fixedClock('2026-11-28'));
} else {
  startReal();
}

/* Offline support and Home Screen install. Only in the built app, so the dev server never serves stale files. */
if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
