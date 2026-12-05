// Gullak's capture endpoint. Every bank SMS, from either platform, comes through here.
//
//   iPhone (Shortcuts automation)  POST /functions/v1/ingest/<capture key>
//                                  (via https://gullak.sparkstudio.co.in/ingest/<capture key>)
//                                  body: { "text": "...", "received_at": "...", "sender": "VM-HDFCBK" }
//                                  or the raw SMS as text. `sender` is optional; with it, people's messages are
//                                  dropped before the text is read (isBankSender).
//   Android app                    POST /functions/v1/ingest   Authorization: Bearer <user JWT>
//                                  body: { "captures": [ParsedCapture, ...] }   (read on the phone: no SMS text)
//   App "Send test SMS" button     POST /functions/v1/ingest   Authorization: Bearer <user JWT>
//                                  body: { "text": "...", "test": true }
//
// Deployed with JWT verification off: authentication is the capture key or the user's own JWT.
// SMS text is never stored: the iPhone's text is read in memory, Android sends only the parsed payment.
// Parsing and categorising live in packages/core (shared with the Android app and the tests).
// Categories: the owner's saved choice, then the hand-built rules in packages/core, then (for readable
// names only, when GEMINI_API_KEY is set) Gemini Decision 1 at ≥60% probability; otherwise → Review.

import { decisionClassifier } from '../../../packages/core/src/decision.ts';
import {
  processCapture,
  processParsed,
  sha256Hex,
  validateCapture,
  type CaptureResult,
  type IngestDeps,
  type ParsedCapture,
} from '../../../packages/core/src/ingest-core.ts';
import { admin, CORS, json, notifyUser } from '../_shared/server.ts';

const MAX_BODY = 512 * 1024;
const MAX_BATCH = 500;

type Origin = 'shortcut' | 'android' | 'test';

interface Message {
  text: string;
  receivedAt: string | null;
  /** Who sent the SMS, when the Shortcut passes it: people's messages are then dropped before reading. */
  sender?: string | null;
}

/** Keys are `cap_` + lowercase hex, so paste slips (capitals, spaces, quotes) are safe to drop. */
function normaliseKey(raw: string) {
  return raw.toLowerCase().replace(/[^a-z0-9_]/g, '');
}

function keyFromPath(url: string): string | null {
  const parts = new URL(url).pathname.split('/').filter(Boolean);
  const i = parts.lastIndexOf('ingest');
  return i >= 0 && parts[i + 1] ? decodeURIComponent(parts[i + 1]) : null;
}

/** Who is sending: a capture key (iPhone Shortcut) or a signed-in user's token (apps). */
async function resolveUser(req: Request): Promise<{ userId: string; via: 'key' | 'token' } | null> {
  const rawKey = keyFromPath(req.url) ?? req.headers.get('x-capture-key');
  if (rawKey) {
    const key = normaliseKey(rawKey);
    const { data } = await admin.from('capture_keys').select('user_id').eq('key_hash', await sha256Hex(key)).maybeSingle();
    if (!data) {
      console.warn(`capture key rejected: ${key.length} chars ending …${key.slice(-4)}`);
      return null;
    }
    await admin.from('capture_keys').update({ last_used_at: new Date().toISOString() }).eq('user_id', data.user_id);
    return { userId: data.user_id as string, via: 'key' };
  }
  const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (token) {
    const { data } = await admin.auth.getUser(token);
    return data.user ? { userId: data.user.id, via: 'token' } : null;
  }
  return null;
}

function toMessage(v: unknown): Message | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const text = o.text ?? o.message ?? o.body;
  if (typeof text !== 'string' || !text.trim()) return null;
  const at = o.received_at ?? o.receivedAt;
  const sender = o.sender ?? o.from;
  return {
    text,
    receivedAt: typeof at === 'string' || typeof at === 'number' ? String(at) : null,
    sender: typeof sender === 'string' && sender.trim() ? sender.trim().slice(0, 40) : null,
  };
}

interface Body {
  /** iPhone Shortcut / test button: one SMS text. */
  message: Message | null;
  /** Android: payments parsed on the phone. */
  captures: ParsedCapture[] | null;
  test: boolean;
}

async function readBody(req: Request): Promise<Body> {
  const raw = (await req.text()).slice(0, MAX_BODY);
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed?.captures)) {
      return {
        message: null,
        captures: parsed.captures.slice(0, MAX_BATCH).map(validateCapture).filter((c: ParsedCapture | null): c is ParsedCapture => !!c),
        test: false,
      };
    }
    return { message: toMessage(parsed), captures: null, test: parsed?.test === true };
  } catch {
    // plain text body: the SMS itself
    return { message: raw.trim() ? { text: raw, receivedAt: null } : null, captures: null, test: false };
  }
}

const geminiKey = Deno.env.get('GEMINI_API_KEY');
const classify = geminiKey ? decisionClassifier({ apiKey: geminiKey }) : undefined;

function makeDeps(origin: Origin, quiet: boolean): IngestDeps {
  return {
    classify,
    async insertSms(row) {
      // Only when it came and (below) what happened to it: never the SMS text.
      const { data, error } = await admin.from('sms_inbox').insert({ ...row, origin }).select('id').single();
      if (error) throw error;
      return data.id;
    },
    async updateSms(id, patch) {
      const { error } = await admin.from('sms_inbox').update(patch).eq('id', id);
      if (error) throw error;
    },
    async getPayeeRule(userId, payeeKey) {
      const { data } = await admin
        .from('payee_rules')
        .select('category')
        .eq('user_id', userId)
        .eq('payee_key', payeeKey)
        .maybeSingle();
      return data?.category ?? null;
    },
    async insertTransaction(row) {
      const { data, error } = await admin
        .from('transactions')
        .upsert(row, { onConflict: 'user_id,dedupe_key', ignoreDuplicates: true })
        .select('id');
      if (error) throw error;
      return data?.[0]?.id ?? null;
    },
    // Imports of old messages stay silent; one summary notification goes out afterwards.
    notify: quiet ? async () => {} : notifyUser,
  };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json(405, { error: 'POST only' });

  const who = await resolveUser(req);
  if (!who) return json(401, { error: 'Missing or invalid capture key' });

  const { message, captures, test } = await readBody(req);

  try {
    if (captures) {
      // Android: payments already read on the phone. Only a signed-in user may send these.
      if (who.via !== 'token') return json(403, { error: 'Sign in to send payments' });
      const deps = makeDeps('android', false);
      const results: CaptureResult[] = [];
      for (const capture of captures) {
        try {
          results.push(await processParsed(deps, { userId: who.userId, capture, trustDate: true }));
        } catch (err) {
          console.error('capture failed', err);
          results.push({ status: 'unrecognised', reason: 'could not save' });
        }
      }
      const counts = {
        saved: results.filter((r) => r.status === 'saved').length,
        duplicate: results.filter((r) => r.status === 'duplicate').length,
        failed: results.filter((r) => r.status === 'unrecognised').length,
      };
      // Any payment that couldn't be saved fails the whole request, so the phone keeps its place and sends the
      // batch again (the ones already saved come back as duplicates). Never lose a payment silently.
      if (counts.failed) return json(500, { error: 'Some payments could not be saved; send them again', ...counts });
      return json(200, {
        ...counts,
        results,
      });
    }

    if (!message) return json(400, { error: 'Empty message' });
    const origin: Origin = who.via === 'key' ? 'shortcut' : test ? 'test' : 'android';
    const result = await processCapture(makeDeps(origin, false), { userId: who.userId, text: message.text, receivedAt: message.receivedAt, sender: message.sender });
    // Counts only, never the text: shows in the function logs if real bank SMS are being filtered out.
    // Outcome only, never the text or the sender: shows whether real bank SMS are being filtered out, and whether
    // the iPhone Shortcut passes the sender field.
    console.info(
      `capture ${origin}: ${result.status}${'reason' in result ? ` (${result.reason})` : ''} · sender ${message.sender ? 'sent' : 'missing'}`,
    );
    return json(200, result);
  } catch (err) {
    console.error('ingest failed', err);
    return json(500, { error: 'Could not save this message' });
  }
});
