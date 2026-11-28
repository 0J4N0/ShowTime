import { isEmail } from './rules';
import type { Store } from './store';
import type { Failed, Id } from './types';

/* ───────── Session ─────────
   Demo login (any 6-digit code). The real app logs in with createAuth in src/backend/supabase.ts. */
export function createSession({ store }: { store: Store }) {
  return {
    requestCode(email: string): Failed | { email: string } {
      const mail = (email || '').trim().toLowerCase();
      if (!isEmail(mail)) return { errors: { email: 'Gib eine gültige E-Mail-Adresse ein.' } };
      if (!store.members().some(m => m.email === mail && !m.removed)) return { errors: { email: 'Diese E-Mail ist nicht freigeschaltet.' } };
      return { email: mail };
    },
    verify(email: string, code: string): Failed | { memberId: Id } {
      if (!/^\d{6}$/.test((code || '').trim())) return { errors: { code: 'Der Code hat 6 Ziffern.' } };
      const m = store.members().find(x => x.email === email && !x.removed);
      if (!m) return { errors: { code: 'Diese E-Mail ist nicht freigeschaltet.' } };
      if (m.invited) store.updateMember(m.id, { invited: false });
      return { memberId: m.id };
    },
  };
}
export type Session = ReturnType<typeof createSession>;
