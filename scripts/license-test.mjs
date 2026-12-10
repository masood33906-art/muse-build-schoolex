// SchoolEx offline licence test (owner directive 2026-12-10).
// Boots the server on a temp DB with licensing ENFORCED (as the packaged
// app does) and checks: unlicensed status + locked data API, invalid keys
// rejected, a valid key activates for 30 days, the same key cannot be used
// twice, a second key cannot jump the queue while one is active, expiry
// re-locks the app, an expired key stays dead, a fresh key reactivates,
// and Reset System wipes data but KEEPS the licence. Then boots a second
// server unenforced (dev / Codespace / demo behaviour) and checks the data
// API stays open there.
//
// The test keys are random and passed via SCHOOLEX_LICENSE_TEST_KEYS —
// the real 40 keys are never in this repo, so no real key is exercised
// here; the hash-matching path is identical either way.
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';

const key1 = crypto.randomBytes(16).toString('hex');
const key2 = crypto.randomBytes(16).toString('hex');
const key1Dashed = key1.toUpperCase().match(/.{1,4}/g).join('-');
process.env.SCHOOLEX_LICENSE_TEST_KEYS = `${key1},${key2}`;
process.env.SCHOOLEX_ENFORCE_LICENSE = '1';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'schoolex-license-'));
const dbPath = path.join(tmp, 'license.db');
process.env.SCHOOLEX_DB = dbPath;
const { startServer } = await import('../server/index.js');

let failures = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`);
  if (!cond) failures++;
};
const j = async (res) => { try { return await res.json(); } catch { return {}; } };

let h = await startServer({ port: 0, dbPath });
const base = `http://127.0.0.1:${h.port}`;
try {
  // 1. Fresh install: unlicensed, data API locked.
  const lic0 = await j(await fetch(`${base}/api/license`));
  check('licence endpoint reports enforced + unlicensed',
    lic0.enforced === true && lic0.status === 'unlicensed', JSON.stringify(lic0));
  const locked = await fetch(`${base}/api/collections`);
  check('data API locked while unlicensed (403 license_required)',
    locked.status === 403 && (await j(locked)).error === 'license_required', `status=${locked.status}`);
  const health = await fetch(`${base}/api/health`);
  check('health stays open while locked', health.status === 200);

  // 2. Bad keys rejected.
  const bad = await j(await fetch(`${base}/api/license/activate`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: 'DEADBEEF' }),
  }));
  check('garbage key rejected (invalid_key)', bad.ok === false && bad.error === 'invalid_key');
  const notIssued = await j(await fetch(`${base}/api/license/activate`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: crypto.randomBytes(16).toString('hex') }),
  }));
  check('well-formed but unissued key rejected', notIssued.ok === false && notIssued.error === 'invalid_key');

  // 3. A valid key activates for 30 days (dashes + lowercase accepted).
  const act = await fetch(`${base}/api/license/activate`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: key1Dashed.toLowerCase() }),
  });
  const actBody = await j(act);
  const expMs = Date.parse(actBody.expiresAt || '');
  check('valid key activates (30 days)', act.status === 200 && actBody.status === 'active' && actBody.daysLeft === 30,
    `status=${act.status} daysLeft=${actBody.daysLeft}`);
  check('expiry is ~30 days out', Math.abs(expMs - (Date.now() + 30 * 86400000)) < 60000);
  const open = await fetch(`${base}/api/collections`);
  check('data API opens after activation', open.status === 200, `status=${open.status}`);

  // 4. One-time rule, part 1: same key again is a no-op success, not a new licence.
  const again = await j(await fetch(`${base}/api/license/activate`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: key1 }),
  }));
  check('same key while active returns already-active', again.ok === true && again.already === true);

  // 5. A second key cannot jump the queue while one is active.
  const queue = await j(await fetch(`${base}/api/license/activate`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: key2 }),
  }));
  check('second key while active rejected (license_active)', queue.ok === false && queue.error === 'license_active');

  // 6. Simulate expiry: move expires_at 1 day into the past.
  h.getDb().prepare("UPDATE app_meta SET value = ? WHERE key = 'license_expires_at'")
    .run(new Date(Date.now() - 86400000).toISOString());
  const licExp = await j(await fetch(`${base}/api/license`));
  check('expired licence reported as expired', licExp.status === 'expired' && licExp.daysLeft === 0);
  const relocked = await fetch(`${base}/api/collections`);
  check('data API re-locks after expiry', relocked.status === 403, `status=${relocked.status}`);

  // 7. One-time rule, part 2: the expired key is dead — a fresh key is needed.
  const dead = await j(await fetch(`${base}/api/license/activate`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: key1 }),
  }));
  check('expired key cannot be reused (key_already_used)', dead.ok === false && dead.error === 'key_already_used');
  const act2 = await fetch(`${base}/api/license/activate`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: key2 }),
  });
  const act2Body = await j(act2);
  check('a fresh key reactivates after expiry', act2.status === 200 && act2Body.status === 'active' && act2Body.daysLeft === 30);

  // 8. Reset System wipes data but KEEPS the licence (the school paid for it).
  await fetch(`${base}/api/collections/test-key`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ value: [1, 2, 3] }),
  });
  const reset = await j(await fetch(`${base}/api/system/reset`, { method: 'POST' }));
  check('reset wipes data', reset.ok === true && (reset.wiped?.collections ?? -1) >= 0);
  const licAfterReset = await j(await fetch(`${base}/api/license`));
  check('licence survives Reset System', licAfterReset.status === 'active', licAfterReset.status);
  const colsAfterReset = await j(await fetch(`${base}/api/collections`));
  check('collections empty after reset', Object.keys(colsAfterReset.collections || {}).length === 0);
} finally {
  await h.close();
}

// 9. Unenforced (dev / Codespace / demo): licence off, data API open.
delete process.env.SCHOOLEX_ENFORCE_LICENSE;
const tmp2 = fs.mkdtempSync(path.join(os.tmpdir(), 'schoolex-license-dev-'));
const h2 = await startServer({ port: 0, dbPath: path.join(tmp2, 'dev.db') });
const base2 = `http://127.0.0.1:${h2.port}`;
try {
  const licDev = await j(await fetch(`${base2}/api/license`));
  check('unenforced server reports enforced=false',
    licDev.enforced === false && licDev.status === 'unlicensed', JSON.stringify(licDev));
  const openDev = await fetch(`${base2}/api/collections`);
  check('data API open when unenforced', openDev.status === 200, `status=${openDev.status}`);
} finally {
  await h2.close();
}

console.log(failures === 0 ? '\nAll licence checks passed.' : `\n${failures} licence check(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);
