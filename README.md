# Showtime

Plan shows for bands and ensembles: Termine with date options, Ja/Nein answers, Blocker, Venues, Gruppen and Gäste. German UI, built as an iPhone-friendly web app (PWA).

Current state: a working mockup with demo data in memory (nothing is saved on reload). The Supabase backend comes next.

Live: https://0j4n0.github.io/ShowTime/ (deployed from `main` by `.github/workflows/pages.yml`). On iPhone, open it in Safari → Teilen → „Zum Home-Bildschirm“ to install it.

## Run it

```sh
npm install
npm run dev        # http://localhost:5173 — log in with the prefilled demo account
npm test           # domain + UI tests (Vitest, jsdom)
npm run build      # type check + production build into dist/
```

Demo logins (any 6-digit code works): `lena@example.de` (Super-Admin), `max@example.de` (Admin Band), `mia@example.de` (Admin Duo), `kai@example.de` (Gast).

## Structure

```
src/
  domain/     strict TypeScript, no DOM: the rules of the app
    types.ts       records and Verlauf entries
    store.ts       storage seam (in-memory adapter; Supabase adapter planned)
    access.ts      who may see and do what
    availability.ts  the day ledger: who is busy on which day
    termine.ts     commands for Termine (validate, check access, record Verlauf, notify)
    org.ts         venues, groups, people
    session.ts     login
    history.ts     Verlauf → German text
    present.ts     what screens show about a Termin
    places.ts      address suggestions + weather (Photon, Open-Meteo)
    dates.ts, rules.ts, index.ts (createDomain wires everything)
  demo/seed.ts  demo data (written for 28 Nov 2026)
  ui/           plain JS UI: renders the domain, turns clicks into commands
  main.ts       wiring: store + clock + places → domain → UI
tests/          Vitest: domain.test.ts (no DOM), ui.test.ts (jsdom)
```

Domain terms are explained in [GLOSSARY.md](GLOSSARY.md); the original idea is in [idea.md](idea.md).
