// SchoolEx offline product-key licensing (owner directive 2026-12-10).
//
// Model: 40 one-time hexadecimal product keys. Each key activates ONE
// installation for 30 days from the day it is entered; after that the app
// locks again until a new (unused) key is entered. The school's data is
// NEVER deleted by licensing — a locked app only hides it behind the
// activation screen until a valid key is entered.
//
// Offline enforcement, honestly scoped:
//  - The app never phones home, so a key could technically be typed on a
//    second computer, and a user could turn their clock back. This stops
//    honest sharing and casual copying, not a determined attacker.
//  - "One-time" is enforced per installation: the used key's hash is stored
//    in the local database (app_meta) and cannot activate a second time on
//    that installation — including after expiry.
//  - The license lives in app_meta (like the data epoch), so it SURVIVES
//    POST /api/system/reset: resetting wipes school data, not the paid
//    licence. A restored backup carries its own licence with it.
//
// Enforcement is switched on ONLY by the packaged app
// (electron/main.cjs sets SCHOOLEX_ENFORCE_LICENSE=1). Dev, Codespace
// preview and the browser-only demo run unenforced, so existing tests and
// the demo keep working unchanged.
//
// Test seam: SCHOOLEX_LICENSE_TEST_KEYS (comma-separated raw keys) adds
// extra valid keys for scripts/license-test.mjs. It is unset in the
// packaged app, so production only ever accepts the 40 real keys.
import crypto from 'crypto';
import { LICENSE_KEY_HASHES } from './licenseKeys.js';

export const LICENSE_VALID_DAYS = 30;
export const LICENSE_VALID_MS = LICENSE_VALID_DAYS * 24 * 60 * 60 * 1000;

// A key is 32 hex chars; users may type it with dashes, spaces or lowercase.
export function normalizeKey(input) {
  if (typeof input !== 'string') return '';
  return input.toUpperCase().replace(/[^0-9A-F]/g, '');
}

export function hashKey(normalized) {
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

function validHashes() {
  const extra = (process.env.SCHOOLEX_LICENSE_TEST_KEYS || '')
    .split(',')
    .map(normalizeKey)
    .filter((k) => k.length === 32)
    .map(hashKey);
  return new Set([...LICENSE_KEY_HASHES, ...extra]);
}

function getMeta(db, key) {
  const row = db.prepare('SELECT value FROM app_meta WHERE key = ?').get(key);
  return row ? row.value : null;
}

function setMeta(db, key, value) {
  db.prepare(
    'INSERT INTO app_meta(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
  ).run(key, value);
}

// Current licence state for this installation's database.
export function getLicenseStatus(db) {
  const storedHash = getMeta(db, 'license_key_hash');
  const activatedAt = getMeta(db, 'license_activated_at');
  const expiresAt = getMeta(db, 'license_expires_at');
  if (!storedHash || !activatedAt || !expiresAt) {
    return { status: 'unlicensed', activatedAt: null, expiresAt: null, daysLeft: 0 };
  }
  const expMs = Date.parse(expiresAt);
  if (Number.isNaN(expMs) || expMs - Date.now() <= 0) {
    return { status: 'expired', activatedAt, expiresAt, daysLeft: 0 };
  }
  return {
    status: 'active',
    activatedAt,
    expiresAt,
    daysLeft: Math.ceil((expMs - Date.now()) / 86400000),
  };
}

// Validate + store a key. Returns { ok, ...status } on success, or
// { ok: false, error } with error one of:
//   invalid_key — not 32 hex chars, or not one of the issued keys
//   key_already_used — this key already activated (and expired) here
//   license_active — another key is still active on this installation
export function activateLicense(db, rawKey) {
  const normalized = normalizeKey(rawKey);
  if (normalized.length !== 32) return { ok: false, error: 'invalid_key' };
  const hash = hashKey(normalized);
  if (!validHashes().has(hash)) return { ok: false, error: 'invalid_key' };

  const current = getLicenseStatus(db);
  const storedHash = getMeta(db, 'license_key_hash');
  if (current.status === 'active') {
    if (storedHash === hash) return { ok: true, already: true, ...current };
    return { ok: false, error: 'license_active', ...current };
  }
  if (current.status === 'expired' && storedHash === hash) {
    return { ok: false, error: 'key_already_used', ...current };
  }

  const activatedAt = new Date().toISOString();
  const expiresAt = new Date(Date.now() + LICENSE_VALID_MS).toISOString();
  db.tx(() => {
    setMeta(db, 'license_key_hash', hash);
    setMeta(db, 'license_activated_at', activatedAt);
    setMeta(db, 'license_expires_at', expiresAt);
  });
  return { ok: true, already: false, status: 'active', activatedAt, expiresAt, daysLeft: LICENSE_VALID_DAYS };
}
