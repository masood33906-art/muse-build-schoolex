// electron-builder afterPack hook: slim the packaged app (owner directive
// 2026-12-10). Runs after Electron packs the app, before the NSIS
// installer is built. Only deletes files the app never uses:
//  - Chromium locale files except en-US (the app UI is English-only);
//  - ffmpeg.dll (no audio/video playback anywhere in the app).
// Everything else stays: the Electron binary, ICU data and the ANGLE/D3D
// shader DLLs (dxcompiler.dll, d3dcompiler_47.dll) are part of the
// rendering pipeline and removing them risks breaking the app on some PCs.
const fs = require('fs');
const path = require('path');

module.exports = async function afterPack(context) {
  const appOutDir = context.appOutDir;

  const localesDir = path.join(appOutDir, 'locales');
  try {
    for (const file of fs.readdirSync(localesDir)) {
      if (file !== 'en-US.pak') fs.rmSync(path.join(localesDir, file), { force: true });
    }
  } catch (e) {
    // No locales dir (or unreadable): nothing to strip, keep going.
    console.log(`[after-pack] locales strip skipped: ${e.message}`);
  }

  for (const name of ['ffmpeg.dll']) {
    try {
      fs.rmSync(path.join(appOutDir, name), { force: true });
    } catch {}
  }
};
