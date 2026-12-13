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
| **TerminDraft** | The plain input to save a Termin: `{ id?, groupId, title, pointPerson, options, deadline, confirmBy, notes, details?, venue: {id} \| {new} \| null }`. Independent of any form. |
| **Clash** | Saying "Ja" to an Option on a day where the person has a Blocker or already said "Ja" to another Termin. Asks before saving. |
| **Gruppe** | A band/ensemble. Termine belong to one Gruppe; people can be in several. |
| **Gast** | A person invited to specific Termine only. Sees those Termine and their Venues, nothing else (no files, history, blockers). |
| **Ansprechperson** | The member who talks to the venue for a Termin. |
| **Show-Detail** | A tag for what was sold for a Termin ("Feuershow", "Keine Luftakrobatik", "45 Minuten"), so the Gruppe sees at a glance who can play it. Belongs to one Gruppe; archived instead of deleted. Changing them on a Termin is a loud Verlauf entry. |
| **Venue** | A place with address, contacts and info. Belongs to one or more Gruppen. |
| **Verlauf** | The typed history of a Termin (`{ at, by, kind, …data }`), rendered to text by the History module. |
| **Super-Admin / Gruppen-Admin** | Super-Admin manages everything; a Gruppen-Admin manages members and guests of their Gruppe. |
