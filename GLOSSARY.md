# Glossary

Domain terms used in Showtime (UI language is German; code uses the same nouns).

| Term | Meaning |
|---|---|
| **Termin** | An event a Gruppe might play. Status: Entwurf (draft), Bestätigt (confirmed), Abgesagt (cancelled). |
| **Option** | A candidate date of a Termin. A confirmed Termin has exactly one live Option. |
| **Auftritt** | A confirmed Termin, i.e. a show that will happen. |
| **Antwort** | A person's explicit Ja / Nein for an Option. Only explicit choices are stored. |
| **Blocker** | A date range in which a person is unavailable. Belongs to the person, applies in every Gruppe. |
| **Availability** | Whether a person can play an Option, worked out at read time: Antwort if given, otherwise *blockiert* (own Blocker, or "Ja" to another Auftritt that day) or *offen*. Never stored. |
| **Day ledger** | For one person and day: their Blocker, the Options they said "Ja" to, and the Options still open. Every availability rule asks it. |
| **TerminDraft** | The plain input to save a Termin: `{ id?, groupId, title, pointPerson, options, deadline, confirmBy, notes, venue: {id} \| {new} \| null }`. Independent of any form. |
| **Clash** | Saying "Ja" to an Option on a day where the person has a Blocker or already said "Ja" to another Termin. Asks before saving. |
| **Gruppe** | A band/ensemble. Termine belong to one Gruppe; people can be in several. |
| **Gast** | A person invited to specific Termine only. Sees those Termine and their Venues, nothing else (no files, history, blockers). |
| **Ansprechperson** | The member who talks to the venue for a Termin. |
| **Venue** | A place with address, contacts and info. Belongs to one or more Gruppen. |
| **Verlauf** | The typed history of a Termin (`{ at, by, kind, …data }`), rendered to text by the History module. |
| **Super-Admin / Gruppen-Admin** | Super-Admin manages everything; a Gruppen-Admin manages members and guests of their Gruppe. |

## Modules (in `src/domain/`)

| Module | Interface | Notes |
|---|---|---|
| **Clock seam** | `today()`, `now()` | Adapters: `fixedClock(iso)` (demo, tests), `realClock()` (real app). Nothing reads a hard-coded date. |
| **Storage seam** (`createMemoryStore`) | reads return copies; writes are named changes (`createEvent`, `updateEvent`, `addGuest`, `addHistory`, `setAnswer`, `addBlocker`, `setGroupList`, `createVenue`, …) | Verlauf and Gäste are their own records. In-memory adapter now; Supabase adapter = one row write per change. |
| **Access** (`createAccess`) | `can(person, action, thing)`, `visibleEvents`, `visibleVenues`, `venuesFor`, `calendarPeople`, `role` | Mirrors the future row-level-security policies. |
| **Availability** (`createAvailability`) | `day`, `state`, `conflict`, `clashes`, `range`, `counts`, `needsAnswer`, `blockersOf` | All built on the day ledger; nothing automatic is stored. |
| **History** | `describe(entry)`, `reason(entry)`, `reasons(entries)` | Turns Verlauf entries into German. |
| **Termine** (`createTermine`) | `answer`, `confirm`, `move`, `toDraft`, `cancel`, `restore`, `save(TerminDraft)`, `invite`, `uninvite`, `addFiles`, `history`, `previewBlocker`, `addBlocker`, `removeBlocker`, `markRead` | Validates input (`{ errors }`), throws only on no access, records History, marks unread. |
| **Org** (`createOrg`) | `saveVenue`, `shareVenue`, `createGroup`, `addToGroup`, `removeFromGroup`, `toggleAdmin`, `forgetGuest`, `setRemoved` | Same contract as Termine. |
| **Session** (`createSession`) | `requestCode(email)`, `verify(email, code)` | Real app: Supabase Auth email OTP. |
| **Places** (`createPlaces`) | `suggest(text)`, `forecast(venue, option)`, `prefetch(slots)` | Adapters: `livePlaces` (Photon + Open-Meteo), `fakePlaces` (tests). Views never fetch. |
| **Present** (`createPresent`) | `phase`, `label`, `isUpcoming`, `deadlines`, `optionNote`, `blockedReason`, `clashDialog`, `summary`, `forecastSlot` | Everything a screen shows about a Termin; German text lives here and in History. |

UI sheets own their draft and errors (`openSheet({ draft, body(sheet), onOk(sheet) })`); inputs bind with `data-bind`.

Tests: `npm install && npm test`. `tests/domain.test.ts` drives the modules directly; `tests/ui.test.ts` clicks through the UI in jsdom. Both use the fake Places adapter and a fixed clock.
