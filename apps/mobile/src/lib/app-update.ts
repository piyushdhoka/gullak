// Android: Gullak is installed from an APK (no Play Store), so it checks GitHub Releases for a newer one.
// One public, unauthenticated request; nothing about you is sent.

import Constants from 'expo-constants';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

const LATEST = 'https://api.github.com/repos/piyushdhoka/gullak/releases/latest';
export { APK_URL } from './app';

/** 1.10.0 > 1.9.2. Tags may start with "v". */
export function isNewer(latest: string, current: string): boolean {
  const parts = (v: string) => v.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const a = parts(latest);
  const b = parts(current);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  }
  return false;
}

/** The newer version's number when there is one, else null. Android app only. */
export function useApkUpdate(): string | null {
  const [latest, setLatest] = useState<string | null>(null);
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const current = Constants.expoConfig?.version;
    if (!current) return;
    let alive = true;
    fetch(LATEST, { headers: { Accept: 'application/vnd.github+json' } })
      .then((r) => (r.ok ? r.json() : null))
      .then((r: { tag_name?: string } | null) => {
        if (alive && r?.tag_name && isNewer(r.tag_name, current)) setLatest(r.tag_name.replace(/^v/i, ''));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return latest;
}
