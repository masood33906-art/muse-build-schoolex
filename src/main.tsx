import { hydrationPromise } from './utils/storage'; // SchoolEx: installs the backend sync shim before the app loads
import {StrictMode, useState} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { LicenseActivation } from './components/LicenseActivation';
import { fetchLicenseStatus, type LicenseStatus } from './utils/licenseClient';
import './index.css';

navigator.storage?.persist?.();

// Fix P1-1: deterministic startup. The first render waits until backend
// hydration has been applied to localStorage, so App's state initializers
// read the server's copy instead of racing it. The timeout keeps the app
// opening (on the localStorage fallback) if the backend is unreachable —
// offline-first behaviour is unchanged.
//
// Offline licensing (owner directive 2026-12-10): the first render also
// waits for the licence status. In the packaged app the local server
// answers /api/license; if it says the licence is not active, the
// activation screen renders instead of the app. The check fails open
// (demo / dev / unreachable backend) so nothing else changes.
const HYDRATION_TIMEOUT_MS = 3000;

function Boot({ license }: { license: LicenseStatus | null }) {
  const locked = license !== null && license.enforced && license.status !== 'active';
  const [unlocked, setUnlocked] = useState(!locked);
  if (!unlocked && license) {
    return <LicenseActivation status={license} onActivated={() => setUnlocked(true)} />;
  }
  return <App />;
}

let rendered = false;
let licenseResult: LicenseStatus | null = null;

function renderApp() {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <Boot license={licenseResult} />
    </StrictMode>,
  );
}

const renderOnce = () => {
  if (rendered) return;
  rendered = true;
  renderApp();
};

void Promise.allSettled([
  hydrationPromise,
  fetchLicenseStatus().then((s) => { licenseResult = s; }),
]).then(renderOnce);
setTimeout(renderOnce, HYDRATION_TIMEOUT_MS);
