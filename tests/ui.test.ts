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
const S_venues = () => { go('#/venues'); const b = $('[data-act=venues-tab][data-t=venues]'); if (b) click('[data-act=venues-tab][data-t=venues]'); };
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
    expect([...document.querySelectorAll('.sheet [aria-invalid=true]')].map(e => e.id || e.getAttribute('data-bind'))).toEqual(['f-title', 'dates.0.date', 'f-nvname']);
    expect(text('#toast')).toBe('Bitte markierte Felder ausfüllen');
    set('#f-title', 'Behalten');
    expect($('#f-title')!.hasAttribute('aria-invalid')).toBe(false);
    expect([...document.querySelectorAll('.sheet .err')].map(e => e.textContent)).toEqual(['Datum fehlt.', 'Name der Venue fehlt.']);
    click('.sheet-h [data-act=sheet-close]'); click('.alert [data-act=sheet-close]');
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
  it('shows what was sold on rows and the Termin, and filters by it', () => {
    state.me = 'm1'; go('#/list');
    const tagsOf = (title: string) => [...document.querySelectorAll('.row')].find(r => r.querySelector('.t')?.textContent === title)?.querySelectorAll('.dtag');
    expect([...tagsOf('Stadtfest – Bühne am Rhein')!].map(t => t.textContent)).toEqual(['Open Air', '75 Minuten']);
    click('[data-act=set-detail][data-d=sd6]');
    expect(location.hash).toBe('#/list?d=sd6');
    expect([...document.querySelectorAll('main .row .t')].map(x => x.textContent)).toEqual(['Abend in der Kellerbühne', 'Frühjahrsabend in der Kellerbühne']);
    click('[data-act=set-detail][data-d=sd6]');
    expect(location.hash).toBe('#/list');
    go('#/list?d=gone'); // a stale tag is ignored
    expect(document.querySelectorAll('main .row').length).toBeGreaterThan(5);
    go('#/list?d=sd10'); click('[data-act=viewas]'); click('[data-act=pick-user][data-m=m2]'); // Max is not in the Duo
    expect(location.hash).toBe('#/list');
    click('[data-act=viewas]'); click('[data-act=pick-user][data-m=m1]');
    go('#/event/e3');
    expect([...document.querySelectorAll('.dhead .dtag')].map(t => t.textContent)).toEqual(['Open Air', '75 Minuten']);
  });
  it('picks tags in the Termin form, creates one inline, and drops them when the Gruppe changes', () => {
    state.me = 'm1'; go('#/event/e3'); click('[data-act=edit-event]');
    expect([...document.querySelectorAll('.dpick [aria-pressed=true]')].map(x => x.textContent)).toEqual(['75 Minuten', 'Open Air']);
    click('[data-act=f-toggle-detail][data-d=sd4]');
    set('#f-dnew', 'Feuershow'); click('[data-act=f-new-detail]');
    expect([...document.querySelectorAll('.dpick [aria-pressed=true]')].map(x => x.textContent)).toEqual(['75 Minuten', 'Feuershow']);
    expect(($('#f-dnew') as HTMLInputElement).value).toBe('');
    click('[data-act=f-new-detail]');
    expect(text('.sheet #err-dnew')).toBe('Name fehlt.');
    click('[data-act=sheet-ok]');
    expect([...document.querySelectorAll('.dhead .dtag')].map(t => t.textContent)).toEqual(['75 Minuten', 'Feuershow']);
    expect(text('details.hist li:first-child')).toContain('hat Show-Details geändert: +Feuershow, −Open Air');
    go('#/list'); click('[data-act=new-event]');
    click('[data-act=f-toggle-detail][data-d=sd3]');
    set('#f-group', 'g2', 'change');
    expect(document.querySelectorAll('.dpick [aria-pressed=true]').length).toBe(0);
    expect([...document.querySelectorAll('.dpick .chip')].map(x => x.textContent)).toEqual(['Unplugged']);
    click('.sheet-h [data-act=sheet-close]'); click('[data-act=alert-ok]');
  });
  it('manages Show-Details in the Venues tab; guests only see Venues', () => {
    state.me = 'm5'; go('#/venues'); click('[data-act=venues-tab][data-t=show]');
    expect([...document.querySelectorAll('main .sec-h')].map(h => h.textContent)).toEqual(['Band', 'Duo']);
    // one line per Show-Detail; every icon has an intrinsic size so it can't fill the row
    for (const r of document.querySelectorAll('[data-act=edit-detail]')) expect(r.querySelector('.grow.trunc')).not.toBeNull();
    for (const svg of document.querySelectorAll('main svg')) expect([svg.getAttribute('width'), svg.getAttribute('height')].every(v => Number(v) > 0)).toBe(true);
    click('[data-act=new-detail][data-g=g2]'); set('#sd-name', 'LED'); click('[data-act=sheet-ok]');
    expect(text('#toast')).toBe('„LED“ angelegt');
    click('[data-act=new-detail][data-g=g2]'); set('#sd-name', 'led'); click('[data-act=sheet-ok]');
    expect(text('#toast')).toBe('„LED“ gibt es schon');
    click('[data-act=edit-detail][data-d=sd10]'); set('#sd-name', 'LED'); click('[data-act=sheet-ok]');
    expect(text('.sheet .err')).toBe('„LED“ gibt es schon.');
    expect($('#sd-name')!.getAttribute('aria-invalid')).toBe('true');
    click('[data-act=archive-detail]'); click('[data-act=alert-ok]');
    expect($('[data-act=restore-detail][data-d=sd10]')).not.toBeNull();
    go('#/event/e11'); expect(text('.dhead .dtags')).toBe('Unplugged'); // archived, still shown
    go('#/venues'); click('[data-act=restore-detail][data-d=sd10]');
    expect($('[data-act=edit-detail][data-d=sd10]')).not.toBeNull();
    state.me = 'm8'; go('#/venues');
    expect($('[data-act=venues-tab]')).toBeNull();
    expect($('main h1.sr')!.textContent).toBe('Venues');
    state.me = 'm1'; S_venues();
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

describe('icons', () => {
  it('every icon has an intrinsic size, so an unstyled container cannot blow it up', async () => {
    const { IC } = await import('../src/ui/icons');
    for (const [k, v] of Object.entries(IC)) expect(/^<svg[^>]* width="\d+" height="\d+"/.test(v as string), k).toBe(true);
  });
});
