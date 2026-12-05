// Finished Android downloads, from GitHub's own count of gullak.apk per release.  npm run stats
// This counts every download: the website button, the in-app update and direct links.
// Website visits and download taps are in Umami (https://cloud.umami.is), see apps/mobile/src/lib/analytics.ts.

const REPO = 'piyushdhoka/gullak';

const res = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=100`, {
  headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'gullak-stats' },
});
if (!res.ok) {
  console.error(`GitHub answered ${res.status}`);
  process.exit(1);
}
const rows = (await res.json()).map((r) => ({
  release: r.tag_name,
  published: (r.published_at ?? '').slice(0, 10),
  downloads: r.assets.filter((a) => a.name.endsWith('.apk')).reduce((n, a) => n + a.download_count, 0),
}));
const cols = ['release', 'published', 'downloads'];
const widths = cols.map((c) => Math.max(c.length, ...rows.map((r) => String(r[c]).length)));
const line = (vals) => '  ' + vals.map((v, i) => String(v).padStart(widths[i])).join('  ');
console.log('Android: finished APK downloads (GitHub)');
console.log(line(cols));
rows.forEach((r) => console.log(line(cols.map((c) => r[c]))));
console.log(`  total ${rows.reduce((n, r) => n + r.downloads, 0)}`);
