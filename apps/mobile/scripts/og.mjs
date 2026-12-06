// Renders the link-preview image: scripts/og/og.html → public/og.png (1200×630).
// Uses the Edge or Chrome already on this machine (headless), then sharp to compress it.
// The file must stay under 300 KB: WhatsApp shows no image at all above that.
// Usage: npm run og
//
// Social sites cache a preview by its URL. When the image changes, also change its file name here and in
// OG_IMAGE (src/lib/seo.ts) so WhatsApp, LinkedIn, X and Facebook fetch the new one.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import sharp from 'sharp';

const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1');
const page = join(root, 'scripts/og/og.html');
const out = join(root, 'public/og.png');
const WIDTH = 1200;
const HEIGHT = 630;
const MAX_BYTES = 300 * 1024;

const BROWSERS = [
  process.env.CHROME_PATH,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean);
const browser = BROWSERS.find((b) => existsSync(b));
if (!browser) throw new Error('No Edge or Chrome found. Set CHROME_PATH to one.');

const tmp = mkdtempSync(join(tmpdir(), 'gullak-og-'));
const shot = join(tmp, 'og.png');
try {
  execFileSync(
    browser,
    [
      '--headless=new',
      '--disable-gpu',
      '--hide-scrollbars',
      '--force-device-scale-factor=1',
      '--allow-file-access-from-files',
      `--user-data-dir=${join(tmp, 'profile')}`,
      `--window-size=${WIDTH},${HEIGHT}`,
      '--virtual-time-budget=3000',
      `--screenshot=${shot}`,
      pathToFileURL(page).href,
    ],
    { stdio: 'ignore' },
  );
  const meta = await sharp(shot).metadata();
  if (meta.width !== WIDTH || meta.height !== HEIGHT) throw new Error(`Rendered ${meta.width}×${meta.height}, wanted ${WIDTH}×${HEIGHT}`);
  // Opaque 8-bit RGB PNG: every site reads it, and the flat colours compress well.
  await sharp(shot).removeAlpha().png({ compressionLevel: 9, effort: 10, palette: true, quality: 95, colours: 256 }).toFile(out);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

const bytes = statSync(out).size;
console.log(`public/og.png  ${WIDTH}×${HEIGHT}  ${(bytes / 1024).toFixed(0)} KB`);
if (bytes > MAX_BYTES) throw new Error('Over 300 KB: WhatsApp will not show it.');
