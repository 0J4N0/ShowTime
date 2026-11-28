// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createDomain, createMemoryStore, fakePlaces, fixedClock } from '../src/domain';
import { startApp } from '../src/ui/app.js';

/* A fresh real-app start: only the Super-Admin exists, no groups yet. */
it('a Super-Admin without a group is told to create one, and can then add Termine', () => {
  document.body.innerHTML = '<div id="app"><main id="main"></main><nav class="tabbar" id="tabbar"></nav></div><div id="sheet-root"></div><div id="banner"></div><div id="toast"></div>';
  window.scrollTo = () => {};
  const seed = { members: [{ id: 'j', name: 'Jan', email: 'jan@example.de', hue: 0, superAdmin: true }], groups: [], venues: [], blockers: [], events: [], history: [], eventGuests: [], answers: {}, unread: {} };
  const domain = createDomain({ store: createMemoryStore(seed), clock: fixedClock('2026-11-28'), actor: () => 'j', places: fakePlaces });
  startApp(domain, { me: 'j', loginEmail: 'jan@example.de', loggedIn: true });
  location.hash = '#/list'; window.dispatchEvent(new HashChangeEvent('hashchange'));
  expect(document.querySelector('a[href="#/admin"].btn')?.textContent).toBe('Gruppe anlegen');
  expect(document.querySelector('[data-act=new-event]')).toBeNull();
  domain.org.createGroup('Band');
  location.hash = '#/venues'; window.dispatchEvent(new HashChangeEvent('hashchange'));
  expect(document.querySelector('a[href="#/admin"].btn')).toBeNull();
  expect(document.querySelector('[data-act=new-venue]')).not.toBeNull();
});
