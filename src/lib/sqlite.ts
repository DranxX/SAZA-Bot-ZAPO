// By DranxX Creative
import { Database } from 'bun:sqlite';

export function getDB(path: string): Database {
  return new Database(path, { create: true });
}

/** Loose JID equality without baileys helpers — device segments are stripped. */
export function sameJid(a?: string | null, b?: string | null): boolean {
  const norm = (j?: string | null) => String(j || '').split(':')[0].split('@')[0];
  const na = norm(a);
  const nb = norm(b);
  return !!na && !!nb && na === nb;
}

export function jidNumber(jid?: string | null): string {
  return String(jid || '').split(':')[0].split('@')[0];
}

export function phoneJid(num: string): string {
  return num + '@s.whatsapp.net';
}
