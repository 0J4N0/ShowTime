/* Domain types. Terms are explained in GLOSSARY.md. */

export type Id = string;
/** Calendar day, 'YYYY-MM-DD'. */
export type Iso = string;

export interface Contact { name: string; role: string; phone: string }

export interface Member {
  id: Id; name: string; email: string; hue: number;
  superAdmin?: boolean; guest?: boolean; removed?: boolean; invited?: boolean;
}

export interface Group { id: Id; name: string; members: Id[]; admins: Id[]; guests: Id[] }

/** Where a venue is on the map, saved when an address suggestion is picked. Only valid while the address text is unchanged. */
export interface Place { lat: number; lon: number; address: string; street?: string; postcode?: string; city?: string }

export interface Venue { id: Id; name: string; address: string; contacts: Contact[]; notes: string; groupIds: Id[]; place?: Place }

/** A Show-Detail: a tag for what was sold for a Termin ("Feuershow", "45 Minuten"). Belongs to one Gruppe; archived instead of deleted. */
export interface ShowDetail { id: Id; groupId: Id; name: string; archived?: boolean }

/** A candidate date of a Termin. */
export interface DateOption { id: Id; date: Iso; start: string; end: string }

export type Status = 'draft' | 'confirmed' | 'cancelled';

/** An uploaded file. `path` is where the Files seam stored it (demo files have none). */
export interface FileRef { name: string; size: number; path?: string }

/** A Termin as stored (guests and Verlauf are separate records). */
export interface TerminRecord {
  id: Id; groupId: Id; venueId: Id; title: string; status: Status; prevStatus?: Status;
  pointPerson: Id; createdBy: Id; dates: DateOption[]; confirmedDateId: Id | null;
  deadline: Iso; confirmBy: Iso; notes: string; files: FileRef[];
  /** Show-Detail ids, in the order they were picked. */
  details: Id[];
}
/** A Termin as read: the record plus its guest ids. */
export interface Termin extends TerminRecord { guests: Id[] }

export interface Blocker { id: Id; memberId: Id; from: Iso; to: Iso; reason: string }

export type Answer = 'yes' | 'no';
/** What a person's Availability for an Option is, worked out at read time. */
export type AvailabilityState = Answer | 'blocked' | 'pending';

export type ChangedField = 'title' | 'deadline' | 'confirmBy' | 'notes' | 'pointPerson' | 'group' | 'venue';
export interface OptionChange { field: 'date' | 'start' | 'end'; from?: string; to?: string }

/** What happened to a Termin (the Verlauf). */
export type HistoryEvent =
  | { kind: 'created' }
  | { kind: 'answered'; date: Iso; value: Answer; late: boolean }
  | { kind: 'confirmed'; date: Iso }
  | { kind: 'moved'; from: Iso; to: Iso }
  | { kind: 'toDraft'; newOption?: boolean }
  | { kind: 'cancelled' }
  | { kind: 'restored' }
  | { kind: 'optionAdded'; date: Iso }
  | { kind: 'optionRemoved'; date: Iso }
  | { kind: 'optionChanged'; date: Iso; parts: OptionChange[] }
  | { kind: 'fileAdded'; name: string }
  | { kind: 'guestInvited'; name?: string }
  | { kind: 'guestRemoved'; name: string }
  | { kind: 'blockerDecision'; date: Iso; keep: boolean }
  | { kind: 'detailsChanged'; added: string[]; removed: string[] }
  | { kind: 'changed'; field: ChangedField; from?: string; to?: string };

export type HistoryEntry = { at: string; by: Id } & HistoryEvent;
export type StoredHistory = HistoryEntry & { eventId: Id };

/** Why a Termin is unread for someone: a Verlauf entry, or an automatic block. */
export type Notice = HistoryEvent | HistoryEntry | { kind: 'autoBlocked'; cause: 'show' | 'blocker' };

export interface StoreSeed {
  members: Member[]; groups: Group[]; venues: Venue[]; blockers: Blocker[]; details?: ShowDetail[];
  events: TerminRecord[]; history: StoredHistory[]; eventGuests: { eventId: Id; memberId: Id }[];
  answers: Record<string, Answer>; unread: Record<string, Notice[]>;
}

/** Field errors returned by commands for bad input. */
export type Errors = Record<string, string>;
export interface Failed { errors: Errors }

export interface Clock { today(): Iso; now(): string }
