// Bank SMS Gullak couldn't read, kept only on this device so you can add them by hand. The server never
// stores SMS text (see /privacy).
//  - iPhone / web: the service worker (public/sw.js) puts each one here from its push notification, in the
//    Cache Storage bucket below, which both the worker and the page can read.
//  - Android: the SMS sync (lib/sms.ts) puts them here (AsyncStorage) straight from the phone's inbox.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

import type { SmsMessage } from './types';

/** Must match UNREAD_CACHE in public/sw.js. */
const CACHE = 'gullak-unread-sms';
const KEY = 'gullak.unread-sms';
const MAX = 100;

const web = Platform.OS === 'web';
const hasCaches = () => web && typeof caches !== 'undefined';
const urlOf = (id: string) => `/__unread-sms/${encodeURIComponent(id)}`;

export async function listUnread(): Promise<SmsMessage[]> {
  let list: SmsMessage[] = [];
  if (web) {
    if (!hasCaches()) return [];
    const cache = await caches.open(CACHE);
    const keys = await cache.keys();
    list = (
      await Promise.all(keys.map(async (k) => ((await cache.match(k))?.json() as Promise<SmsMessage>) ?? null))
    ).filter((m): m is SmsMessage => !!m);
  } else {
    const raw = await AsyncStorage.getItem(KEY);
    list = raw ? (JSON.parse(raw) as SmsMessage[]) : [];
  }
  return list.sort((a, b) => b.received_at.localeCompare(a.received_at));
}

export async function saveUnread(items: SmsMessage[]): Promise<void> {
  if (!items.length) return;
  if (web) {
    if (!hasCaches()) return;
    const cache = await caches.open(CACHE);
    await Promise.all(items.map((m) => cache.put(urlOf(m.id), new Response(JSON.stringify(m)))));
    return;
  }
  const byId = new Map((await listUnread()).map((m) => [m.id, m]));
  items.forEach((m) => byId.set(m.id, m));
  const list = [...byId.values()].sort((a, b) => b.received_at.localeCompare(a.received_at)).slice(0, MAX);
  await AsyncStorage.setItem(KEY, JSON.stringify(list));
}

export async function removeUnread(id: string): Promise<void> {
  if (web) {
    if (hasCaches()) await (await caches.open(CACHE)).delete(urlOf(id));
    return;
  }
  const list = (await listUnread()).filter((m) => m.id !== id);
  await AsyncStorage.setItem(KEY, JSON.stringify(list));
}

/** Signing out: nothing of the last account stays on the device. */
export async function clearUnread(): Promise<void> {
  if (web) {
    if (hasCaches()) await caches.delete(CACHE);
    return;
  }
  await AsyncStorage.removeItem(KEY);
}
