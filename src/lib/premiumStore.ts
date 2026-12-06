// By DranxX Creative
/**
 * Premium store — SQLite (bun:sqlite) premium user management with monthly credits.
 * Port of SAZA-Bot-JS premiumStore for zapo (string JIDs, no baileys helpers).
 */
import path from 'path';
import fs from 'fs';
import { getDB, sameJid, jidNumber, phoneJid } from './sqlite.ts';
import type { Database } from 'bun:sqlite';

const DB_DIR = path.join(process.cwd(), 'db', 'premium');
const DB_PATH = path.join(DB_DIR, 'premium.db');

export const MONTHLY_PREMIUM_CREDITS = 10;

let db: Database | undefined;
function open(): Database {
  if (db && !fs.existsSync(DB_PATH)) { try { (db as any).close?.(); } catch {} db = undefined; }
  if (db) return db;
  if (!fs.existsSync(DB_DIR)) fs.mkdirSync(DB_DIR, { recursive: true });
  db = getDB(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec(`
    CREATE TABLE IF NOT EXISTS premium (
      jid           TEXT PRIMARY KEY,
      number        TEXT NOT NULL,
      expiry        INTEGER,
      lid           TEXT,
      credits       INTEGER NOT NULL DEFAULT 10,
      credit_period TEXT NOT NULL,
      added_at      INTEGER NOT NULL,
      updated_at    INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_premium_number ON premium(number);
    CREATE INDEX IF NOT EXISTS idx_premium_lid ON premium(lid);
  `);
  return db;
}

function currentPeriod(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function cleanExpired(): void {
  open().query('DELETE FROM premium WHERE expiry IS NOT NULL AND expiry <= ?').run(Date.now());
}

function findEntry(list: any[], target: any): any | null {
  return list.find((entry) => sameEntry(entry, target)) || null;
}

function sameEntry(entry: any, target: any): boolean {
  if (entry?.jid && target?.jid && sameJid(entry.jid, target.jid)) return true;
  if (entry?.number && target?.number && entry.number === target.number) return true;
  if (entry?.lid && target?.lid && entry.lid === target.lid) return true;
  return false;
}

function resolveTarget(jid?: string | null, senderLid: string | null = null, groupMetadata: any = null) {
  const sourceJid = String(jid || '').trim();
  const sourceLid = String(senderLid || '').trim();
  const targetJid = sourceJid || sourceLid;
  if (!targetJid) return null;

  let number: string | null = null;
  let lid: string | null = null;

  if (sourceLid.endsWith('@lid')) lid = jidNumber(sourceLid);
  if (targetJid.endsWith('@lid')) {
    lid = jidNumber(targetJid);
    number = phoneFromLid(targetJid, groupMetadata);
  } else {
    number = jidNumber(targetJid);
  }
  if (!lid && sourceJid.endsWith('@lid')) lid = jidNumber(sourceJid);

  return { jid: number ? phoneJid(number) : targetJid, number: number || null, lid };
}

function phoneFromLid(jid: string, groupMetadata: any): string | null {
  if (!String(jid || '').endsWith('@lid')) return null;
  if (!groupMetadata?.participants) return null;
  const participant = groupMetadata.participants.find((item: any) => sameJid(item.id, jid) || sameJid(item.lid, jid));
  if (!participant?.phoneNumber) return null;
  return jidNumber(participant.phoneNumber);
}

function normalizeEntry(entry: any, period: string): boolean {
  if (!entry || typeof entry !== 'object') return false;
  let changed = false;

  if (!entry.credit_period || entry.credit_period !== period) {
    entry.credit_period = period;
    entry.credits = MONTHLY_PREMIUM_CREDITS;
    changed = true;
  }
  if (!Number.isInteger(entry.credits) || entry.credits < 0) {
    entry.credits = Math.max(0, parseInt(entry.credits, 10) || 0);
    changed = true;
  }
  if (!entry.added_at) {
    entry.added_at = Date.now();
    changed = true;
  }
  if (changed) entry.updated_at = Date.now();
  return changed;
}

function getCleanList(period = currentPeriod()): any[] {
  cleanExpired();
  const rows = open().query('SELECT * FROM premium').all() as any[];
  let changed = false;
  for (const entry of rows) changed = normalizeEntry(entry, period) || changed;
  if (changed) {
    const upd = open().query('UPDATE premium SET credit_period=?, credits=?, added_at=?, updated_at=? WHERE jid=?');
    for (const e of rows) upd.run(e.credit_period, e.credits, e.added_at, e.updated_at, e.jid);
  }
  return rows;
}

const EMPTY_PROFILE = (jid = '', number = '', lid: string | null = null) => ({
  isPremium: false, credits: 0, creditPeriod: currentPeriod(),
  number, jid, lid, expiry: null, addedAt: null, updatedAt: null,
});

export function listPremiumUsers(): any[] {
  return getCleanList().map((entry) => ({ ...entry, isPremium: true }));
}

export function getPremiumProfile(jid?: string | null, senderLid: string | null = null, groupMetadata: any = null) {
  const target = resolveTarget(jid, senderLid, groupMetadata);
  if (!target) return EMPTY_PROFILE();

  const entry = findEntry(getCleanList(), target);
  if (!entry) return EMPTY_PROFILE(target.jid, target.number || '', target.lid);

  return {
    isPremium: true, credits: entry.credits, creditPeriod: entry.credit_period,
    number: entry.number, jid: entry.jid, lid: entry.lid,
    expiry: entry.expiry, addedAt: entry.added_at, updatedAt: entry.updated_at,
  };
}

export function addPremiumUser(jid: string, groupMetadata: any = null, durationSec = 0): { ok: false; error: string } | { ok: true; created: boolean; entry: any } {
  const target = resolveTarget(jid, null, groupMetadata);
  if (!target) return { ok: false, error: 'Target tidak valid.' };

  const db = open();
  const period = currentPeriod();
  const list = getCleanList();
  const entry = findEntry(list, target);
  const expiry = durationSec > 0 ? Date.now() + durationSec * 1000 : null;
  const now = Date.now();
  const newLid = target.lid || null;

  if (entry) {
    db.query('UPDATE premium SET jid=?, number=?, expiry=?, lid=?, updated_at=? WHERE jid=?')
      .run(target.jid, target.number, expiry, newLid, now, entry.jid);
    const updated = db.query('SELECT * FROM premium WHERE jid = ?').get(target.jid) as any;
    normalizeEntry(updated, period);
    return { ok: true, created: false, entry: { ...updated, isPremium: true } };
  }

  db.query(`INSERT INTO premium (jid, number, expiry, lid, credits, credit_period, added_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(target.jid, target.number, expiry, newLid, MONTHLY_PREMIUM_CREDITS, period, now, now);
  const created = db.query('SELECT * FROM premium WHERE jid = ?').get(target.jid) as any;
  return { ok: true, created: true, entry: { ...created, isPremium: true } };
}

export function deletePremiumUser(jid: string, groupMetadata: any = null): { ok: false; error: string } | { ok: true; entry: any } {
  const target = resolveTarget(jid, null, groupMetadata);
  if (!target) return { ok: false, error: 'Target tidak valid.' };

  const entry = findEntry(getCleanList(), target);
  if (!entry) return { ok: false, error: 'User tidak ada di daftar premium.' };

  open().query('DELETE FROM premium WHERE jid = ?').run(entry.jid);
  return { ok: true, entry: { ...entry, isPremium: true } };
}

export function setPremiumCredits(jid: string, senderLid: string | null = null, groupMetadata: any = null, credits = 0) {
  return modifyPremiumCredits(jid, senderLid, groupMetadata, () => Math.max(0, parseInt(String(credits), 10) || 0));
}

export function addPremiumCredits(jid: string, senderLid: string | null = null, groupMetadata: any = null, amount = 0) {
  return modifyPremiumCredits(jid, senderLid, groupMetadata, (c) => c + Math.max(0, parseInt(String(amount), 10) || 0));
}

export function removePremiumCredits(jid: string, senderLid: string | null = null, groupMetadata: any = null, amount = 0) {
  return modifyPremiumCredits(jid, senderLid, groupMetadata, (c) => Math.max(0, c - Math.max(0, parseInt(String(amount), 10) || 0)));
}

export function consumePremiumCredit(jid: string, senderLid: string | null = null, groupMetadata: any = null, amount = 1) {
  const target = resolveTarget(jid, senderLid, groupMetadata);
  if (!target) return { ok: false, error: 'Target tidak valid.' };

  const entry = findEntry(getCleanList(), target);
  if (!entry) return { ok: false, error: 'User belum premium.' };

  const cost = Math.max(1, parseInt(String(amount), 10) || 1);
  if (entry.credits < cost) return { ok: false, error: 'Kredit tidak cukup.', entry: { ...entry, isPremium: true } };

  const newCredits = entry.credits - cost;
  open().query('UPDATE premium SET credits=?, updated_at=? WHERE jid=?').run(newCredits, Date.now(), entry.jid);
  const updated = open().query('SELECT * FROM premium WHERE jid = ?').get(entry.jid) as any;
  return { ok: true, entry: { ...updated, isPremium: true } };
}

function modifyPremiumCredits(jid: string, senderLid: string | null, groupMetadata: any, fn: (c: number) => number) {
  const target = resolveTarget(jid, senderLid, groupMetadata);
  if (!target) return { ok: false, error: 'Target tidak valid.' };

  const entry = findEntry(getCleanList(), target);
  if (!entry) return { ok: false, error: 'User belum premium.' };

  const newCredits = fn(entry.credits);
  open().query('UPDATE premium SET credits=?, updated_at=? WHERE jid=?').run(newCredits, Date.now(), entry.jid);
  const updated = open().query('SELECT * FROM premium WHERE jid = ?').get(entry.jid) as any;
  return { ok: true, entry: { ...updated, isPremium: true } };
}
