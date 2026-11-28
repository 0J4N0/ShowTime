import type { Id } from './types';

/* ───────── Files seam ─────────
   Where uploaded PDFs and images live. Adapters: memoryFiles (demo + tests) and Supabase Storage (src/backend). */
export interface UploadFile { name: string; size: number; type?: string }
export interface FilesAdapter {
  /** Stores the file and returns its path. */
  upload(eventId: Id, file: UploadFile): Promise<string>;
  /** A short-lived link to open the file, or null if it can't be found. */
  url(path: string): Promise<string | null>;
}

export const MAX_FILE_MB = 20;
export const fileProblem = (f: UploadFile): string | null =>
  !(f.type === 'application/pdf' || (f.type || '').startsWith('image/') || /\.(pdf|jpe?g|png|heic|webp)$/i.test(f.name)) ? `${f.name}: nur PDFs oder Bilder.`
  : f.size > MAX_FILE_MB * 1024 * 1024 ? `${f.name} ist größer als ${MAX_FILE_MB} MB.` : null;

export function memoryFiles(): FilesAdapter {
  const urls = new Map<string, string>(); let n = 0;
  return {
    async upload(eid, f) {
      const path = `${eid}/${++n}-${f.name}`;
      try { if (f instanceof Blob) urls.set(path, URL.createObjectURL(f)); } catch { /* no object URLs (tests) */ }
      return path;
    },
    async url(path) { return urls.get(path) ?? null; },
  };
}
