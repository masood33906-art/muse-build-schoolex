// Activation screen for offline product-key licensing (owner directive
// 2026-12-10). Shown instead of the app while the installation has no
// active licence (first run, or the 30-day licence expired). Entering a
// valid key unlocks the app for 30 days. The school's data is never
// deleted by licensing — after activation the page reloads so the app
// hydrates from the (still intact) local database.
import React, { useMemo, useState } from 'react';
import { GraduationCap, KeyRound, Lock, CheckCircle2, AlertTriangle } from 'lucide-react';
import { activateLicenseKey, type LicenseStatus } from '../utils/licenseClient';

const CONTACT_EMAIL = 'masood33906@gmail.com';

function formatKeyInput(value: string): string {
  const hex = value.toUpperCase().replace(/[^0-9A-F]/g, '').slice(0, 32);
  return hex.match(/.{1,4}/g)?.join('-') ?? '';
}

function formatDate(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

const ERROR_TEXT: Record<string, string> = {
  invalid_key: "That key doesn't look right. Check the key and try again.",
  key_already_used: 'This key was already used on this computer. Please enter a new key.',
  license_active: 'This computer already has an active licence.',
};

export function LicenseActivation({
  status,
  onActivated,
}: {
  status: LicenseStatus;
  onActivated: () => void;
}) {
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const expired = status.status === 'expired';
  const expiresText = useMemo(
    () => (status.expiresAt ? formatDate(status.expiresAt) : ''),
    [status.expiresAt],
  );

  const submit = async () => {
    if (key.replace(/[^0-9A-F]/g, '').length !== 32 || busy) return;
    setBusy(true);
    setError(null);
    const result = await activateLicenseKey(key);
    if (result.ok) {
      // A licence was already active for this key, or it just activated:
      // reload so the app re-hydrates from the local database now that the
      // licence is active (the first hydration was refused while locked).
      setDone(true);
      setTimeout(() => {
        onActivated();
        window.location.reload();
      }, 900);
      return;
    }
    setBusy(false);
    setError(ERROR_TEXT[result.error ?? ''] ?? 'Could not activate. Please try again.');
  };

  return (
    <div className="min-h-screen bg-surface-1 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-surface-10 border border-edge-21 p-6 space-y-5 shadow-2xl">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-emerald-600/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center">
            <GraduationCap className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-white">SchoolEx</h1>
            <p className="text-xs text-slate-400">Offline school management</p>
          </div>
        </div>

        <div className="space-y-2">
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <Lock className="w-4 h-4 text-emerald-400" />
            {expired ? 'Your licence has expired' : 'Activate SchoolEx'}
          </h2>
          <p className="text-sm text-slate-300 leading-relaxed">
            {expired
              ? `Your 30-day licence ended on ${expiresText}. Enter a new product key to keep using SchoolEx — your students, fees and records are all still here.`
              : 'Enter your product key to unlock SchoolEx for 30 days. Each key works on one computer and is valid for one month.'}
          </p>
        </div>

        {done ? (
          <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
            <p className="text-sm text-emerald-200 font-semibold">Activated — loading your school…</p>
          </div>
        ) : (
          <div className="space-y-3">
            <label className="block">
              <span className="block text-xs font-semibold text-slate-300 mb-1.5">Product key</span>
              <input
                type="text"
                value={key}
                onChange={(e) => setKey(formatKeyInput(e.target.value))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void submit();
                }}
                placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
                autoFocus
                autoComplete="off"
                spellCheck={false}
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-17 border border-edge-21 text-white text-sm font-mono tracking-wider placeholder:text-slate-600 focus:outline-none focus:border-emerald-500/60"
              />
            </label>
            {error && (
              <p className="text-xs text-rose-300 flex items-start gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 mt-px shrink-0" />
                {error}
              </p>
            )}
            <button
              type="button"
              onClick={() => void submit()}
              disabled={busy || key.replace(/[^0-9A-F]/g, '').length !== 32}
              className="w-full px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:bg-emerald-900/60 disabled:text-slate-400 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition-all"
            >
              <KeyRound className="w-4 h-4" />
              {busy ? 'Checking…' : 'Activate'}
            </button>
          </div>
        )}

        <p className="text-xs text-slate-500 leading-relaxed border-t border-edge-21 pt-4">
          Need a key? One key costs Rs 1,500 and is valid for 30 days. Email{' '}
          <span className="text-slate-300 font-semibold">{CONTACT_EMAIL}</span> to get one.
        </p>
      </div>
    </div>
  );
}
