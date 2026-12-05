// Search-engine housekeeping for the website build (run by npm around build:web).
//
//   node scripts/seo.mjs sitemap   before the build: writes public/sitemap.xml. Each page's <lastmod> is the
//                                  last commit that changed it (or today, if it has uncommitted changes), so
//                                  search engines recrawl a page when it really changed.
//   node scripts/seo.mjs clean     after the build: removes what Expo exports but the website must not serve:
//                                  /_sitemap (Expo's list of every route, signed-in screens included) and the
//                                  route-group copies of each page (/(site)/faq, /(tabs)/index…), which would be
//                                  duplicates of /faq and /.

import { execFileSync } from 'node:child_process';
import { existsSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://gullak.sparkstudio.co.in';

// Keep in step with PAGES in src/lib/seo.ts. Every public page's copy lives in the shared files too.
const SHARED = ['src/components/landing.web.tsx', 'src/components/landing.module.css', 'src/lib/seo.ts'];
const PAGES = [
  { path: '/', file: 'src/app/(tabs)/index.tsx', priority: '1.0', changefreq: 'weekly' },
  { path: '/how-it-works', file: 'src/app/(site)/how-it-works.tsx', priority: '0.8', changefreq: 'monthly' },
  { path: '/features', file: 'src/app/(site)/features.tsx', priority: '0.8', changefreq: 'monthly' },
  { path: '/install', file: 'src/app/(site)/install.tsx', priority: '0.9', changefreq: 'monthly' },
  { path: '/faq', file: 'src/app/(site)/faq.tsx', priority: '0.7', changefreq: 'monthly' },
  { path: '/privacy', file: 'src/app/(site)/privacy.tsx', priority: '0.5', changefreq: 'yearly' },
];

const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
// The local calendar date (the site is Indian; toISOString() would give the UTC date, a day behind before 5:30 am).
const today = () => new Date().toLocaleDateString('en-CA');

function lastChanged(files) {
  try {
    if (git('status', '--porcelain', '--', ...files)) return today();
    return git('log', '-1', '--format=%cs', '--', ...files) || today();
  } catch {
    return today(); // not a git checkout (e.g. a CI tarball)
  }
}

function sitemap() {
  const urls = PAGES.map((p) => {
    const loc = `${SITE}${p.path}`;
    return `  <url><loc>${loc}</loc><lastmod>${lastChanged([p.file, ...SHARED])}</lastmod><changefreq>${p.changefreq}</changefreq><priority>${p.priority}</priority></url>`;
  });
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
  writeFileSync(join(root, 'public/sitemap.xml'), xml);
  console.log(`sitemap.xml: ${PAGES.length} pages`);
}

function clean() {
  const dist = join(root, 'dist');
  if (!existsSync(join(dist, 'index.html'))) throw new Error('dist/index.html is missing: run the web build first');
  const removed = ['_sitemap.html', '(site)', '(tabs)'].filter((f) => existsSync(join(dist, f)));
  removed.forEach((f) => rmSync(join(dist, f), { recursive: true, force: true }));
  console.log(`removed from dist: ${removed.join(', ') || 'nothing'}`);
}

const cmd = process.argv[2];
if (cmd === 'sitemap') sitemap();
else if (cmd === 'clean') clean();
else {
  console.error('usage: node scripts/seo.mjs sitemap|clean');
  process.exit(1);
}
