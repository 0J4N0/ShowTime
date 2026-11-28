// @vitest-environment jsdom
import { beforeAll, describe, expect, it } from 'vitest';
import { createDomain, createMemoryStore, fakePlaces, fixedClock } from '../src/domain';
import { demoSeed } from '../src/demo/seed';
import { startApp } from '../src/ui/app.js';

/* Boots the real UI in jsdom on the demo data and clicks through it. */
const state: { me: string; loginEmail: string; loggedIn?: boolean; demo?: boolean; device?: unknown } = { me: 'm1', loginEmail: 'lena@example.de', demo: true };
const errors: string[] = [];
const $ = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const text = (sel: string) => $(sel)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
const click = (sel: string) => { const el = $(sel); if (!el) throw new Error('missing ' + sel); el.dispatchEvent(new MouseEvent('click', { bubbles: true })); };
const go = (hash: string) => { location.hash = hash; window.dispatchEvent(new HashChangeEvent('hashchange')); };
const set = (sel: string, v: string, type = 'input') => { const el = $(sel) as HTMLInputElement; el.value = v; el.dispatchEvent(new Event(type, { bubbles: true })); };
const submit = (sel: string) => $(sel)!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));

beforeAll(() => {
  document.body.innerHTML = '<div id="app"><main id="main"></main><nav class="tabbar" id="tabbar"></nav></div><div id="sheet-root"></div><div id="banner"></div><div id="toast"></div>';
  window.scrollTo = () => {};
  window.addEventListener('error', e => errors.push(e.message));
  let app: { refresh(): void } | undefined;
  const domain = createDomain({ store: createMemoryStore(demoSeed()), clock: fixedClock('2026-11-28'), actor: () => state.me, places: fakePlaces, onPlacesChange: () => app?.refresh() });
  app = startApp(domain, state);
});

describe('UI', () => {
  it('logs in and lists what needs an answer', () => {
    submit('[data-form=login-email]'); submit('[data-form=login-code]');
    expect([...document.querySelectorAll('#h-need + .group .row .t')].map(x => x.textContent)).toEqual(['Clubnacht im Gebäude 9', 'Lesung mit Musik', 'Abend in der Kellerbühne', 'Stadtfest – Bühne am Rhein']);
  });
  it('asks before a second Ja on the same day', () => {
    go('#/event/e11');
    expect(text('.dcard .note')).toBe('Automatisch abgesagt: du spielst „Weihnachtskonzert in der Kulturkirche“');
    click('[data-act=answer][data-d=d111][data-v=yes]');
    expect(text('#al-t')).toBe('So., 20. Dez.: trotzdem Ja?');
    click('[data-act=alert-ok]');
    expect($('[data-d=d111][data-v=yes]')!.getAttribute('aria-pressed')).toBe('true');
  });
  it('shows command errors in the form and keeps the draft on cancel', () => {
    go('#/list'); click('[data-act=new-event]'); set('#f-venue', '__new', 'change'); click('[data-act=sheet-ok]');
    expect([...document.querySelectorAll('.sheet .err')].map(e => e.textContent)).toEqual(['Titel fehlt.', 'Datum fehlt.', 'Name der Venue fehlt.']);
    set('#f-title', 'Behalten'); click('.sheet-h [data-act=sheet-close]'); click('.alert [data-act=sheet-close]');
    expect(($('#f-title') as HTMLInputElement).value).toBe('Behalten');
    click('.sheet-h [data-act=sheet-close]'); click('[data-act=alert-ok]');
  });
  it('blocker with a conflict needs a decision', () => {
    go('#/calendar'); click('[data-act=new-blocker]'); set('#b-from', '2027-02-13'); set('#b-to', '2027-02-13'); click('[data-act=sheet-ok]');
    expect(($('[data-act=sheet-ok]') as HTMLButtonElement).disabled).toBe(true);
    click('[data-act=b-choice][data-v=no]'); click('[data-act=sheet-ok]');
    expect(text('#toast')).toBe('Blocker gespeichert, 1 Absage');
  });
  it('picking an address suggestion saves its position', async () => {
    state.me = 'm1'; go('#/venues'); click('[data-act=new-venue]');
    const name = $('#v-name') as HTMLInputElement; name.focus(); set('#v-name', 'Kloster Eschwege');
    await new Promise(r => setTimeout(r, 300)); // suggestions are debounced
    click('#sg-v-name [data-act=pick-suggest]');
    expect(($('#v-addr') as HTMLTextAreaElement).value).toBe('Teststraße 1, 50667 Köln');
    expect($('#ph-v-addr')!.hidden).toBe(false);
    set('#v-addr', 'Teststraße 1, 50667 Köln (Hinterhof)'); expect($('#ph-v-addr')!.hidden).toBe(true);
    set('#v-addr', 'Teststraße 1, 50667 Köln'); expect($('#ph-v-addr')!.hidden).toBe(false);
    click('[data-act=sheet-ok]');
    expect(location.hash).toMatch(/#\/venue\/v\d+/);
    go(location.hash);
    expect(($('a.act-cell[href*="maps.apple.com"]') as HTMLAnchorElement).href).toContain('ll=50.94,6.96');
  });
  it('uploads a PDF and opens it', async () => {
    state.me = 'm1'; go('#/event/e1');
    const input = $('input[data-upload]') as HTMLInputElement;
    Object.defineProperty(input, 'files', { value: [new File(['%PDF'], 'rider.pdf', { type: 'application/pdf' })], configurable: true });
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise(r => setTimeout(r, 20));
    expect(text('#toast')).toBe('Datei hinzugefügt');
    const opened: string[] = [];
    window.open = (() => ({ close() {}, location: { set href(u: string) { opened.push(u); } } })) as unknown as typeof window.open;
    const rows = [...document.querySelectorAll('[data-act=open-file]')] as HTMLElement[];
    rows[rows.length - 1].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await new Promise(r => setTimeout(r, 20));
    expect(opened).toHaveLength(1);
  });
  it('turns notifications on and copies the calendar link (real app)', async () => {
    let on = false; const copied: string[] = [];
    state.device = {
      pushState: async () => on ? 'on' : 'off', enablePush: async () => { on = true; return 'on'; }, disablePush: async () => { on = false; return 'off'; },
      calendarUrl: async () => ({ https: 'https://x.test/cal?t=abc', webcal: 'webcal://x.test/cal?t=abc' }),
    };
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t: string) => { copied.push(t); } }, configurable: true });
    go('#/list'); click('[data-act=viewas]');
    await new Promise(r => setTimeout(r, 10));
    click('[data-act=push-on]');
    await new Promise(r => setTimeout(r, 10));
    expect(on).toBe(true);
    expect($('[data-act=push-off]')).not.toBeNull();
    click('.sheet-h [data-act=sheet-close]');
    go('#/calendar'); click('[data-act=cal-sync]'); click('[data-act=cal-copy]');
    await new Promise(r => setTimeout(r, 10));
    expect(copied).toEqual(['https://x.test/cal?t=abc']);
    click('.sheet-h [data-act=sheet-close]');
    delete state.device;
  });
  it('weather arrives after rendering', async () => {
    go('#/event/e13');
    await new Promise(r => setTimeout(r, 20));
    expect(text('.wxcard')).toContain('Bewölkt');
  });
  it('every view renders for every role; guests see no files, Verlauf or edit', () => {
    for (const who of ['m1', 'm2', 'm5', 'm6', 'm8']) {
      state.me = who;
      for (const h of ['#/list', '#/event/e1', '#/event/e4', '#/event/e11', '#/calendar', '#/venues', '#/venue/v2', '#/admin', '#/group/g1', '#/group/all']) go(h);
    }
    go('#/event/e4');
    expect(/Dateien|Verlauf|Gast einladen|Bearbeiten/.test($('main')!.textContent!)).toBe(false);
    expect(errors).toEqual([]);
  });
});
