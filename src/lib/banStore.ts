// By DranxX Creative
/**
 * Ban store — SQLite (bun:sqlite) backed ban list with optional expiry.
 * Port of SAZA-Bot-JS banStore for zapo (string JIDs, no baileys helpers).
 */
import path from 'path';
import fs from 'fs';
import { getDB, sameJid, jidNumber, phoneJid } from './sqlite.ts';
import type { Database } from 'bun:sqlite';

const DB_DIR = path.join(process.cwd(), 'db', 'banned');
const DB_PATH = path.join(DB_DIR, 'banned.db');

let db: Database | undefined;
function open(): Database {
  if (db && !fs.existsSync(DB_PATH)) { try { (db as any).close?.(); } catch {} db = undefined; }
  if (db) return db;
  if (!fs.existsSync(DB_DIR)) fs.mkdirSync(DB_DIR, { recursive: true });
  db = getDB(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec(`
    CREATE TABLE IF NOT EXISTS banned (
      jid    TEXT PRIMARY KEY,
      number TEXT NOT NULL,
      expiry INTEGER,
      lid    TEXT,
      reason TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_banned_number ON banned(number);
    CREATE INDEX IF NOT EXISTS idx_banned_lid ON banned(lid);
  `);
  return db;
}

function cleanExpired(): void {
  open().query('DELETE FROM banned WHERE expiry IS NOT NULL AND expiry <= ?').run(Date.now());
}

export function isBanned(senderJid?: string | null, senderLid?: string | null, groupMetadata?: any): { banned: boolean; entry?: any } {
  cleanExpired();
  const phoneNumber = jidNumber(senderJid);
  const lidNumber = senderLid ? jidNumber(senderLid) : (senderJid?.endsWith('@lid') ? phoneNumber : null);

  let resolvedPhone = phoneNumber;
  if (senderJid?.endsWith('@lid') && groupMetadata?.participants) {
    const p = groupMetadata.participants.find((p: any) => sameJid(p.id, senderJid) || sameJid(p.lid, senderJid));
    if (p?.phoneNumber) resolvedPhone = jidNumber(p.phoneNumber);
  }

  const rows = open().query('SELECT * FROM banned').all() as any[];
  const entry = rows.find((e) => {
    if (sameJid(e.jid, senderJid)) return true;
    if (senderLid && sameJid(e.jid, senderLid)) return true;
    if (e.number === phoneNumber) return true;
    if (resolvedPhone && e.number === resolvedPhone) return true;
    if (lidNumber && e.lid === lidNumber) return true;
    return false;
  });

  if (!entry) return { banned: false };
  if (entry.expiry && entry.expiry <= Date.now()) {
    open().query('DELETE FROM banned WHERE jid = ?').run(entry.jid);
    return { banned: false };
  }
  return { banned: true, entry };
}

export function addBan(jid: string, groupMetadata: any, durationSec = 0): { ok: boolean; created: boolean; entry: any } {
  cleanExpired();
  const db = open();

  const phone = resolvePhone(jid, groupMetadata);
  const displayNum = phone || jidNumber(jid);
  const targetJid = phone ? phoneJid(phone) : jid;
  const lidNum = jid.endsWith('@lid') ? jidNumber(jid) : null;
  const expiry = durationSec > 0 ? Date.now() + durationSec * 1000 : null;

  const rows = db.query('SELECT * FROM banned').all() as any[];
  const existing = rows.find((e) => isSameTarget(e, jid, phone, lidNum));

  db.query('INSERT OR REPLACE INTO banned (jid, number, expiry, lid, reason) VALUES (?, ?, ?, ?, ?)')
    .run(phone ? phoneJid(phone) : jid, phone || displayNum, expiry, lidNum || null, existing?.reason || null);

  return { ok: true, created: !existing, entry: { jid: targetJid, number: displayNum, expiry, lid: lidNum || null } };
}

export function addTemporaryBan(jid: string, groupMetadata: any, durationSec = 180, reason = 'spam'): { ok: boolean; entry: any } {
  cleanExpired();
  const db = open();

  const phone = resolvePhone(jid, groupMetadata);
  const displayNum = phone || jidNumber(jid);
  const lidNum = jid.endsWith('@lid') ? jidNumber(jid) : null;

  const rows = db.query('SELECT * FROM banned').all() as any[];
  const existing = rows.find((e) => isSameTarget(e, jid, phone, lidNum));

  const newExpiry = Date.now() + durationSec * 1000;
  const expiry = existing?.expiry && existing.expiry > newExpiry ? existing.expiry : newExpiry;

  db.query('INSERT OR REPLACE INTO banned (jid, number, expiry, lid, reason) VALUES (?, ?, ?, ?, ?)')
    .run(phone ? phoneJid(phone) : jid, displayNum, expiry, lidNum || null, reason);

  return { ok: true, entry: { jid: displayNum, number: displayNum, expiry, lid: lidNum || null, reason } };
}

export function removeBan(jid: string, groupMetadata: any): { ok: boolean; error?: string; entry?: any } {
  cleanExpired();
  const db = open();

  const phone = resolvePhone(jid, groupMetadata);
  const lidNum = jid.endsWith('@lid') ? jidNumber(jid) : null;
  const rows = db.query('SELECT * FROM banned').all() as any[];
  const idx = rows.findIndex((e) => isSameTarget(e, jid, phone, lidNum));

  if (idx === -1) return { ok: false, error: 'User tidak ada di daftar ban.' };
  const entry = rows[idx];
  db.query('DELETE FROM banned WHERE jid = ?').run(entry.jid);
  return { ok: true, entry };
}

export function listBans(): any[] {
  cleanExpired();
  return open().query('SELECT * FROM banned').all() as any[];
}

// ── Helpers ──────────────────────────────────────────────────────────────

function resolvePhone(jid: string, groupMetadata: any): string | null {
  if (!jid) return null;
  if (jid.endsWith('@s.whatsapp.net')) return jidNumber(jid);
  if (jid.endsWith('@lid') && groupMetadata?.participants) {
    const p = groupMetadata.participants.find((p: any) => sameJid(p.id, jid) || sameJid(p.lid, jid));
    if (p?.phoneNumber) return jidNumber(p.phoneNumber);
    return null;
  }
  return jidNumber(jid);
}

function isSameTarget(entry: any, jid: string, phoneNum: string | null, lidNum: string | null): boolean {
  if (sameJid(entry.jid, jid)) return true;
  if (phoneNum && entry.number === phoneNum) return true;
  if (lidNum && entry.lid === lidNum) return true;
  return false;
}
