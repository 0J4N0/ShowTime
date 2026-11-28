import { createAccess } from './access';
import { createAvailability } from './availability';
import { createFormat } from './dates';
import { createHistory } from './history';
import { createOrg } from './org';
import { createPlaces, type PlacesAdapter } from './places';
import { createPresent } from './present';
import { createSession } from './session';
import type { Store } from './store';
import { createTermine } from './termine';
import type { Clock, Id } from './types';

export * from './types';
export { createMemoryStore, type Store } from './store';
export { fixedClock, realClock, liveDates, sortDate, LBL } from './rules';
export { addDays } from './dates';
export { livePlaces, fakePlaces } from './places';
export type { TerminDraft } from './termine';

/** Wires all domain modules together. `actor` is whoever is acting right now (the logged-in person). */
export function createDomain({ store, clock, actor, places, onPlacesChange = () => {} }:
  { store: Store; clock: Clock; actor: () => Id; places: PlacesAdapter; onPlacesChange?: () => void }) {
  const fmt = createFormat(clock.today);
  const access = createAccess(store);
  const availability = createAvailability(store, access, clock);
  const org = createOrg({ store, access, actor });
  const termine = createTermine({ store, access, availability, org, actor, clock });
  return {
    store, clock, fmt, access, availability, org, termine,
    history: createHistory(fmt),
    session: createSession({ store }),
    present: createPresent({ store, availability, clock, fmt }),
    places: createPlaces(places, () => onPlacesChange()),
  };
}
export type Domain = ReturnType<typeof createDomain>;
