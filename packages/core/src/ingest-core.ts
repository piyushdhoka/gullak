// The capture pipeline, independent of the database and HTTP layer so it can be unit-tested.
// The Supabase ingest function wires these deps to Postgres and push notifications.

import { categorize, isCategory, isOpaquePayee, smsHints, type CategorySource, type SmsHints } from './categorize.ts';
import { parseSms, payeeKeyOf, type Channel, type Direction } from './parse-sms.ts';
import { paymentPush, unreadSmsPush, type RichPush } from './push-voice.ts';
import { sha256Bytes } from './sha256.ts';

export type SmsStatus = 'parsed' | 'duplicate' | 'ignored' | 'unrecognised';

export interface NewTransaction {
  user_id: string;
  sms_id: string;
  occurred_at: string;
  amount: number;
  direction: Direction;
  payee: string | null;
  payee_key: string | null;
  merchant: string | null;
  vpa: string | null;
  category: string;
  category_source: CategorySource;
  bank: string | null;
  account: string | null;
  upi_ref: string | null;
  channel: Channel;
  dedupe_key: string;
}

export interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
}

export interface ClassifyInput {
  payee: string | null;
  vpa: string | null;
  direction: Direction;
}

export interface ClassifyResult {
  category: string;
  /** 0–1, how sure the AI provider is. */
  confidence: number;
}

/** Model answers below this probability are not used; the payee goes to Review instead. */
export const MODEL_MIN_CONFIDENCE = 0.6;

export interface IngestDeps {
  /** One row per bank SMS: when it came and what happened to it. Never the SMS text. */
  insertSms(row: { user_id: string; received_at: string }): Promise<string>;
  updateSms(id: string, patch: { status: SmsStatus; reason: string | null }): Promise<void>;
  getPayeeRule(userId: string, payeeKey: string): Promise<string | null>;
  /**
   * Optional AI provider, plugged in later. Only asked for readable names the hand-built rules can't
   * place (never for QR codes / IDs). May return null or throw: the payment still saves and goes to Review.
   */
  classify?(input: ClassifyInput): Promise<ClassifyResult | null>;
  /** Returns the new row id, or null when dedupe_key already exists for this user. */
  insertTransaction(row: NewTransaction): Promise<string | null>;
  notify(userId: string, payload: PushPayload): Promise<void>;
}

export interface CaptureInput {
  userId: string;
  text: string;
  /** The SMS sender, when the iPhone Shortcut passes it: messages from people are dropped unread. */
  sender?: string | null;
  receivedAt?: string | null;
  now?: Date;
  /** Override MODEL_MIN_CONFIDENCE. */
  minConfidence?: number;
}

export type CaptureResult =
  | { status: 'saved'; transactionId: string; transaction: NewTransaction }
  | { status: 'duplicate' }
  | { status: 'ignored' | 'unrecognised'; reason: string };

const MAX_SMS_LENGTH = 2000;

// The iPhone Shortcut forwards every incoming message. Only one that names an amount *and* uses banking words is
// read; personal chats ("did you get the card I sent?") and anything else are dropped without being stored.
const AMOUNT = /(?:rs\.?|inr|₹)\s*\.?\s*\d[\d,]*/i;
const BANKING =
  /\b(debited|credited|debit|credit|a\/c|acct|account|upi|neft|imps|rtgs|card|txn|transaction|withdrawn|withdrawal|spent|refund|paid|purchase|sent|received|bank|vpa)\b/i;

export function looksFinancial(text: string): boolean {
  return AMOUNT.test(text) && BANKING.test(text);
}

/**
 * Banks and merchants send from registered sender IDs ("VM-HDFCBK", "AD-AXISBK-S"; some phones drop the
 * prefix and show "HDFCBK") or short codes ("56767"); people send from phone numbers (or a saved name). The Android app only
 * reads SMS from senders of this shape, so personal chats are never read.
 */
/** A person's number (+91 98765 43210, 9876543210): banks send from IDs and short codes instead. */
export function isPhoneNumber(address: string): boolean {
  return /^\+?\d{7,}$/.test(address.trim().replace(/[\s()-]/g, ''));
}

export function isBankSender(address: string): boolean {
  const id = address.trim().toUpperCase();
  if (isPhoneNumber(id)) return false;
  if (/^\d{5,6}$/.test(id)) return true;
  // Bare IDs are the 6-character DLT header ("HDFCBK"), so short names like "Mom" never match.
  if (/^[A-Z0-9]{6}$/.test(id)) return /[A-Z]/.test(id);
  return /^[A-Z]{2}-[A-Z0-9]{3,9}(?:-[A-Z])?$/.test(id);
}

export async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  // Hermes (the Android app's JS engine) has no crypto.subtle: without this fallback every bank SMS threw here
  // on the phone and nothing was ever sent.
  const subtle = (globalThis as { crypto?: { subtle?: SubtleCrypto } }).crypto?.subtle;
  const digest = subtle ? new Uint8Array(await subtle.digest('SHA-256', bytes)) : sha256Bytes(bytes);
  return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function normaliseReceivedAt(value: string | null | undefined, now: Date): string {
  if (value) {
    const d = new Date(value);
    // Accept times up to 2 days old and not more than 5 minutes in the future.
    if (!Number.isNaN(d.getTime()) && d.getTime() <= now.getTime() + 5 * 60_000 && d.getTime() >= now.getTime() - 2 * 86_400_000) {
      return d.toISOString();
    }
  }
  return now.toISOString();
}

/**
 * The notification for a saved payment, in Gullak's voice (push-voice.ts): the amount and who in the title,
 * a short line plus action buttons below. A RichPush is a PushPayload with extras the service worker draws.
 */
export function formatPush(txn: NewTransaction, id: string): RichPush {
  return paymentPush({
    id,
    amount: txn.amount,
    direction: txn.direction,
    merchant: txn.merchant,
    payee: txn.payee,
    category: txn.category,
    category_source: txn.category_source,
    bank: txn.bank,
    account: txn.account,
  });
}

/**
 * A bank SMS boiled down to the payment it describes. The Android app builds this on the phone and sends only
 * this, never the SMS text. The iPhone path builds it on the server from the Shortcut's text, in memory.
 */
export interface ParsedCapture {
  amount: number;
  direction: Direction;
  payee: string | null;
  vpa: string | null;
  bank: string | null;
  account: string | null;
  upi_ref: string | null;
  channel: Channel;
  /** When the phone received the SMS (ISO time). */
  received_at: string;
  /** One-way hash of the SMS and the minute it arrived, for spotting the same SMS twice. */
  fingerprint: string;
  hints: SmsHints;
}

export type PhoneParse =
  | { status: 'ready'; capture: ParsedCapture }
  | { status: 'ignored' | 'unrecognised'; reason: string };

/** sha256 of the SMS (spacing and case ignored) plus the minute it arrived: two identical SMS at different times stay two. */
export async function smsFingerprint(text: string, receivedAt: string): Promise<string> {
  const norm = text.replace(/\s+/g, ' ').trim().toLowerCase();
  return sha256Hex(`${norm}|${receivedAt.slice(0, 16)}`);
}

/** Reads one SMS where it is (the phone, or the ingest function's memory). The text is not kept in the result. */
export async function parseCapture(rawText: string, receivedAt: string): Promise<PhoneParse> {
  const text = (rawText ?? '').slice(0, MAX_SMS_LENGTH);
  if (!looksFinancial(text)) return { status: 'ignored', reason: 'not a bank message' };
  const parsed = parseSms(text);
  if (parsed.kind !== 'transaction') return { status: parsed.kind, reason: parsed.reason };
  const t = parsed.txn;
  return {
    status: 'ready',
    capture: {
      amount: t.amount,
      direction: t.direction,
      payee: t.payee,
      vpa: t.vpa,
      bank: t.bank,
      account: t.account,
      upi_ref: t.upiRef,
      channel: t.channel,
      received_at: receivedAt,
      fingerprint: await smsFingerprint(text, receivedAt),
      hints: smsHints(text),
    },
  };
}

const CHANNELS: readonly Channel[] = ['upi', 'card', 'netbanking', 'atm', 'other'];
const str = (v: unknown, max: number): string | null =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null;

/** Checks a ParsedCapture that came over the network. Null when it can't be trusted. */
export function validateCapture(v: unknown): ParsedCapture | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const amount = typeof o.amount === 'number' ? o.amount : NaN;
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1e9) return null;
  if (o.direction !== 'debit' && o.direction !== 'credit') return null;
  const channel = CHANNELS.includes(o.channel as Channel) ? (o.channel as Channel) : 'other';
  const fingerprint = typeof o.fingerprint === 'string' && /^[0-9a-f]{64}$/.test(o.fingerprint) ? o.fingerprint : null;
  const receivedAt = str(o.received_at, 40);
  if (!fingerprint || !receivedAt) return null;
  const h = (o.hints ?? {}) as Record<string, unknown>;
  return {
    amount: Math.round(amount * 100) / 100,
    direction: o.direction,
    payee: str(o.payee, 120),
    vpa: str(o.vpa, 120),
    bank: str(o.bank, 60),
    account: str(o.account, 8),
    upi_ref: str(o.upi_ref, 40),
    channel,
    received_at: receivedAt,
    fingerprint,
    hints: { refund: h.refund === true, p2a: h.p2a === true, p2m: h.p2m === true },
  };
}

export interface ParsedInput {
  userId: string;
  capture: ParsedCapture;
  now?: Date;
  minConfidence?: number;
  /**
   * The Android app reads SMS days later if it wasn't opened (and the phone blocked the receiver): keep the
   * phone's date up to a year back instead of the 2-day window, and don't buzz for those old ones.
   */
  trustDate?: boolean;
}

const DAY_MS = 86_400_000;

function trustedDate(value: string, now: Date): string | null {
  const t = new Date(value).getTime();
  if (Number.isNaN(t) || t > now.getTime() + 5 * 60_000 || t < now.getTime() - 400 * DAY_MS) return null;
  return new Date(t).toISOString();
}

/** Saves a payment from a ParsedCapture: category, de-duplication, notification. No SMS text involved. */
export async function processParsed(deps: IngestDeps, input: ParsedInput): Promise<CaptureResult> {
  const now = input.now ?? new Date();
  const c = input.capture;
  const receivedAt = (input.trustDate && trustedDate(c.received_at, now)) || normaliseReceivedAt(c.received_at, now);
  const old = now.getTime() - new Date(receivedAt).getTime() > 2 * DAY_MS;
  const smsId = await deps.insertSms({ user_id: input.userId, received_at: receivedAt });

  const payeeKey = payeeKeyOf(c.payee, c.vpa);
  const rule = payeeKey ? await deps.getPayeeRule(input.userId, payeeKey) : null;
  const guess = categorize({ direction: c.direction, channel: c.channel, payee: c.payee, vpa: c.vpa, hints: c.hints }, rule);
  const { merchant } = guess;
  let category: string = guess.category;
  let categorySource: CategorySource = guess.source;
  if (guess.source === 'unknown' && deps.classify && !isOpaquePayee(c.payee, c.vpa)) {
    try {
      const answer = await deps.classify({ payee: c.payee, vpa: c.vpa, direction: c.direction });
      if (answer && isCategory(answer.category) && answer.confidence >= (input.minConfidence ?? MODEL_MIN_CONFIDENCE)) {
        category = answer.category;
        categorySource = 'model';
      }
    } catch {
      // Model down or slow: leave it for Review.
    }
  }

  const dedupeKey = c.upi_ref ? `upi:${c.upi_ref}:${c.direction}` : `sms:${c.fingerprint}`;

  const row: NewTransaction = {
    user_id: input.userId,
    sms_id: smsId,
    occurred_at: receivedAt,
    amount: c.amount,
    direction: c.direction,
    payee: c.payee,
    payee_key: payeeKey,
    merchant,
    vpa: c.vpa,
    category,
    category_source: categorySource,
    bank: c.bank,
    account: c.account,
    upi_ref: c.upi_ref,
    channel: c.channel,
    dedupe_key: dedupeKey,
  };

  const id = await deps.insertTransaction(row);
  if (!id) {
    await deps.updateSms(smsId, { status: 'duplicate', reason: dedupeKey });
    return { status: 'duplicate' };
  }

  await deps.updateSms(smsId, { status: 'parsed', reason: null });
  try {
    if (!old) await deps.notify(input.userId, formatPush(row, id));
  } catch {
    // A failed push must never lose the transaction.
  }
  return { status: 'saved', transactionId: id, transaction: row };
}

/**
 * The iPhone path: the Shortcut sends the SMS text. It is read here in memory and never stored. A bank SMS
 * Gullak can't read comes back to its owner only inside their own push notification (Web Push payloads are
 * end-to-end encrypted), which opens Add with it filled in.
 */
export async function processCapture(deps: IngestDeps, input: CaptureInput): Promise<CaptureResult> {
  const now = input.now ?? new Date();
  const text = (input.text ?? '').slice(0, MAX_SMS_LENGTH);
  const receivedAt = normaliseReceivedAt(input.receivedAt, now);

  // A phone number is a person: drop it unread. Any other sender (a bank ID, or a bank saved as a contact
  // name like "HDFC Bank") goes on to the usual check below.
  if (input.sender && isPhoneNumber(input.sender)) return { status: 'ignored', reason: 'not a bank message (not stored)' };
  const parsed = await parseCapture(text, receivedAt);
  if (parsed.status === 'ignored' && parsed.reason === 'not a bank message') {
    return { status: 'ignored', reason: 'not a bank message (not stored)' };
  }
  if (parsed.status !== 'ready') {
    const smsId = await deps.insertSms({ user_id: input.userId, received_at: receivedAt });
    await deps.updateSms(smsId, { status: parsed.status, reason: parsed.reason });
    if (parsed.status === 'unrecognised') {
      try {
        await deps.notify(input.userId, unreadSmsPush({ id: smsId, body: text, received_at: receivedAt, reason: parsed.reason }));
      } catch {
        // Nothing else to do: the SMS is not kept anywhere.
      }
    }
    return { status: parsed.status, reason: parsed.reason };
  }
  return processParsed(deps, { userId: input.userId, capture: parsed.capture, now, minConfidence: input.minConfidence });
}
