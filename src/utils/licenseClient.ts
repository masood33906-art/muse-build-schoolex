// Offline licence client for the desktop app (owner directive 2026-12-10).
//
// The licence check FAILS OPEN: in the browser-only demo (VITE_DEMO) and
// whenever the local backend is unreachable (dev / browser-only mode),
// there is no licence to enforce and the app opens normally. Only the
// packaged app's local server answers /api/license with enforced: true,
// and only then does a non-active licence show the activation screen.
import { DEMO } from './storage';

export type LicenseStatus = {
  enforced: boolean;
  status: 'unlicensed' | 'active' | 'expired';
  activatedAt: string | null;
  expiresAt: string | null;
  daysLeft: number;
};

// null = no licence to enforce here (demo, dev, or backend unreachable).
export async function fetchLicenseStatus(): Promise<LicenseStatus | null> {
  if (DEMO) return null;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 2000);
    const res = await fetch('/api/license', { signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    return (await res.json()) as LicenseStatus;
  } catch {
    return null;
  }
}

export type ActivateResult = {
  ok: boolean;
  error?: 'invalid_key' | 'key_already_used' | 'license_active';
  status?: LicenseStatus['status'];
  activatedAt?: string | null;
  expiresAt?: string | null;
  daysLeft?: number;
};

export async function activateLicenseKey(key: string): Promise<ActivateResult> {
  try {
    const res = await fetch('/api/license/activate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key }),
    });
    const data = (await res.json().catch(() => ({}))) as ActivateResult;
    return { ...data, ok: res.ok };
  } catch {
    return { ok: false };
  }
}
