// The analytics setup script (analytics.ts) run against a fake browser and a fake Umami: which pageviews are
// sent, which taps become events, and that nothing happens off the live site.
import { describe, expect, it } from 'vitest';

import { ANALYTICS_SETUP } from './analytics';
import { APK_URL } from './app';

type Fn = (...a: any[]) => any;

function run({ host = 'gullak.sparkstudio.co.in', os = '', standalone = false, storage = {} as Record<string, string> } = {}) {
  const tracked: [string, unknown][] = [];
  const listeners: Record<string, Fn[]> = {};
  const store = new Map(Object.entries(storage));
  const location = { hostname: host, origin: `https://${host}`, pathname: '/install' };
  const window: any = { umami: { track: (n: string, d: unknown) => tracked.push([n, d]) } };
  const document = {
    documentElement: { getAttribute: () => os || null },
    addEventListener: (t: string, fn: Fn) => (listeners[t] ??= []).push(fn),
  };
  const navigator = { standalone };
  const localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  const addEventListener = (t: string, fn: Fn) => (listeners['window:' + t] ??= []).push(fn);
  const matchMedia = () => ({ matches: false });
  window.matchMedia = matchMedia;
  new Function('window', 'document', 'navigator', 'localStorage', 'location', 'addEventListener', 'matchMedia', 'umami', ANALYTICS_SETUP)(
    window, document, navigator, localStorage, location, addEventListener, matchMedia, window.umami,
  );
  const tap = (attrs: Record<string, string>, inNav = false, text = '') => {
    const a = { getAttribute: (k: string) => attrs[k] ?? null, closest: (s: string) => (s === 'nav' ? (inNav ? {} : null) : null), textContent: text };
    listeners.click?.forEach((fn) => fn({ target: { closest: () => a } }));
  };
  const load = () => listeners['window:load']?.forEach((fn) => fn());
  return { tracked, tap, load, beforeSend: window.gullakBeforeSend as Fn, store };
}

describe('analytics setup', () => {
  it('sends pageviews for the public website only', () => {
    const { beforeSend } = run();
    const pv = (url: string) => beforeSend('event', { url, website: 'x' });
    expect(pv('/faq')).toBeTruthy();
    expect(pv('/?utm_source=x')).toBeTruthy();
    expect(pv('https://gullak.sparkstudio.co.in/privacy')).toBeTruthy();
    expect(pv('/activity')).toBe(false);
    expect(pv('/sign-in')).toBe(false);
  });

  it('drops pageviews from the signed-in app and the Home Screen app, keeps named events', () => {
    expect(run({ storage: { 'gullak.auth': '{}' } }).beforeSend('event', { url: '/' })).toBe(false);
    const home = run({ standalone: true });
    expect(home.beforeSend('event', { url: '/' })).toBe(false);
    expect(home.beforeSend('event', { url: '/', name: 'iphone-installed' })).toBeTruthy();
  });

  it('turns download and star taps into events', () => {
    const { tracked, tap } = run({ os: 'android' });
    tap({ href: APK_URL }, false, 'Download for Android');
    tap({ href: '/install' }, false, 'Add to iPhone');
    tap({ href: '/install' }, true, 'Get Gullak');
    tap({ href: '/faq' });
    tap({ href: 'https://github.com/piyushdhoka/gullak', 'data-star': '' }, true);
    tap({ href: 'https://github.com/piyushdhoka/gullak', 'data-star': '' });
    tap({ href: 'https://github.com/piyushdhoka/gullak' }, false, 'Source code');
    expect(tracked).toEqual([
      ['download-android', { page: '/install', label: 'Download for Android' }],
      ['download-iphone', { page: '/install' }],
      ['get-gullak', { page: '/install', os: 'android' }],
      ['github-star', { page: '/install', from: 'nav' }],
      ['github-star', { page: '/install', from: 'page' }],
    ]);
  });

  it('counts an iPhone install once, on the first Home Screen open', () => {
    const storage: Record<string, string> = {};
    const first = run({ os: 'ios', standalone: true, storage });
    first.load();
    first.load();
    expect(first.tracked).toEqual([['iphone-installed', undefined]]);
    expect(run({ os: 'ios', standalone: false }).tracked).toEqual([]);
  });

  it('does nothing off the live site', () => {
    const { tracked, tap, load } = run({ host: 'localhost', os: 'ios', standalone: true });
    tap({ href: APK_URL });
    load();
    expect(tracked).toEqual([]);
  });
});
