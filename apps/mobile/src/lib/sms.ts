// Android: read bank SMS on this phone and turn them into payments. The SMS is read here, on the phone:
// only the payment it describes (amount, payee, bank, time…) goes to Gullak, never the SMS text.
// Only senders shaped like bank IDs ("VM-HDFCBK", "HDFCBK", "56767") are read; personal chats never are.
// Runs when the app opens and, with the app closed, from the SMS receiver (modules/sms-inbox) via
// a background task (lib/sms-task.ts).

import AsyncStorage from '@react-native-async-storage/async-storage';
import { isBankSender, parseCapture, sha256Hex, type CaptureResult, type ParsedCapture } from '@gullak/core';
import { PermissionsAndroid, Platform } from 'react-native';

import { SmsInbox, type InboxSms } from '../../modules/sms-inbox';
import { supabase } from './api';
import { saveUnread } from './local-sms';
import type { SmsMessage } from './types';

/** Payments per request: the server checks every payee (sometimes with an AI call), so requests stay short. */
const BATCH = 50;
const PAGE = 500;

/** False on web, iPhone and Expo Go (no native SMS reader there). */
export const smsSupported = Platform.OS === 'android' && SmsInbox != null;

const markKey = (userId: string) => `gullak.sms.since.${userId}`;
/** SMS already handled at exactly the mark's millisecond, so a second one in that millisecond isn't skipped. */
const edgeKey = (userId: string) => `gullak.sms.edge.${userId}`;
const userKey = 'gullak.sms.user';

/** Time (ms) of the newest SMS read so far, or null while SMS capture is off. */
export async function smsMark(userId: string): Promise<number | null> {
  const v = await AsyncStorage.getItem(markKey(userId));
  return v ? Number(v) : null;
}

/** Turns capture on from this moment: SMS already on the phone are never read or sent. */
export async function startSms(userId: string): Promise<number> {
  const mark = (await smsMark(userId)) ?? Date.now();
  await AsyncStorage.setItem(markKey(userId), String(mark));
  await AsyncStorage.setItem(userKey, userId);
  return mark;
}

/**
 * Signing out: SMS capture stops for this phone. Whoever signs in next turns it on again in Setup, from that
 * moment, so one account's SMS never end up in another's.
 */
export async function forgetSmsCapture(): Promise<void> {
  const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith('gullak.sms.'));
  if (keys.length) await AsyncStorage.multiRemove(keys);
}

/** The account the background task syncs for (the one that turned capture on, while signed in). */
export async function smsUser(): Promise<string | null> {
  return AsyncStorage.getItem(userKey);
}

export async function hasSmsPermission(): Promise<boolean> {
  const p = PermissionsAndroid.PERMISSIONS;
  return (await PermissionsAndroid.check(p.READ_SMS)) && (await PermissionsAndroid.check(p.RECEIVE_SMS));
}

export async function askSmsPermission(): Promise<boolean> {
  const p = PermissionsAndroid.PERMISSIONS;
  const r = await PermissionsAndroid.requestMultiple([p.READ_SMS, p.RECEIVE_SMS]);
  return r[p.READ_SMS] === PermissionsAndroid.RESULTS.GRANTED && r[p.RECEIVE_SMS] === PermissionsAndroid.RESULTS.GRANTED;
}

export interface SyncResult {
  /** Payments sent to the server. */
  sent: number;
  /** New payments saved. */
  saved: number;
  /** Already in Gullak. */
  duplicate: number;
  /** Bank SMS Gullak couldn't read: kept on this phone for Add by hand. */
  unread: number;
  /** The payments saved by this run, for notifications. */
  payments: Extract<CaptureResult, { status: 'saved' }>[];
}

let running: Promise<SyncResult> | null = null;

/**
 * Reads bank SMS that arrived after the last sync (never before startSms). Resumable: the mark moves forward
 * after every batch, so an interrupted run picks up where it stopped. One run at a time (the receiver and
 * opening the app can't send the same SMS twice; the server also drops repeats).
 */
export function syncSms(userId: string, opts: { onProgress?: (r: SyncResult) => void } = {}): Promise<SyncResult> {
  running ??= run(userId, opts).finally(() => {
    running = null;
  });
  return running;
}

const idOf = (m: InboxSms) => `${m.address}|${m.date}|${m.body.length}`;

async function run(userId: string, { onProgress }: { onProgress?: (r: SyncResult) => void }) {
  if (!SmsInbox) throw new Error('Reading SMS needs the installed Gullak app.');
  const total: SyncResult = { sent: 0, saved: 0, duplicate: 0, unread: 0, payments: [] };
  let since = await smsMark(userId);
  if (since === null) return total;
  let edge = new Set<string>(JSON.parse((await AsyncStorage.getItem(edgeKey(userId))) ?? '[]') as string[]);

  const moveMark = async (to: number, handled: InboxSms[]) => {
    // Everything up to `to` is done; remember which SMS at exactly `to` were, since the next read includes `to`.
    edge = to === since ? new Set([...edge, ...handled.filter((m) => m.date === to).map(idOf)]) : new Set(handled.filter((m) => m.date === to).map(idOf));
    since = to;
    await AsyncStorage.setItem(markKey(userId), String(to));
    await AsyncStorage.setItem(edgeKey(userId), JSON.stringify([...edge]));
  };

  for (;;) {
    const page = (await SmsInbox.readInbox(since, PAGE)).filter((m) => !edge.has(idOf(m)));
    if (!page.length) break;
    const bank = page.filter((m) => isBankSender(m.address));
    const captures: { sms: InboxSms; capture: ParsedCapture }[] = [];
    const unread: SmsMessage[] = [];
    for (const sms of bank) {
      const receivedAt = new Date(sms.date).toISOString();
      const r = await parseCapture(sms.body, receivedAt);
      if (r.status === 'ready') captures.push({ sms, capture: r.capture });
      else if (r.status === 'unrecognised') {
        unread.push({ id: `local-${(await sha256Hex(idOf(sms))).slice(0, 16)}`, body: sms.body, received_at: receivedAt, status: 'unrecognised', reason: r.reason });
      }
    }
    await saveUnread(unread);
    total.unread += unread.length;

    for (let i = 0; i < captures.length; i += BATCH) {
      const chunk = captures.slice(i, i + BATCH);
      await send(chunk.map((c) => c.capture), total);
      const last = chunk[chunk.length - 1].sms;
      await moveMark(last.date, page.filter((m) => m.date <= last.date));
      onProgress?.({ ...total });
    }
    const end = page[page.length - 1].date;
    await moveMark(end, page);
    if (page.length < PAGE) break;
  }
  return total;
}

async function send(captures: ParsedCapture[], total: SyncResult) {
  if (!captures.length) return;
  const { data, error } = await supabase.functions.invoke<{ saved: number; duplicate: number; results: CaptureResult[] }>('ingest', {
    body: { captures },
  });
  if (error || !data) throw error ?? new Error('Gullak did not answer');
  total.sent += captures.length;
  total.saved += data.saved;
  total.duplicate += data.duplicate;
  total.payments.push(...(data.results ?? []).filter((r): r is Extract<CaptureResult, { status: 'saved' }> => r.status === 'saved'));
}
