import { describe, expect, it, vi } from 'vitest';

import {
  formatPush,
  isBankSender,
  normaliseReceivedAt,
  parseCapture,
  processCapture,
  processParsed,
  validateCapture,
  type IngestDeps,
  type NewTransaction,
} from '../src/ingest-core.ts';

const HDFC = 'Sent Rs.250.00\nFrom HDFC Bank A/C *1234\nTo SWIGGY\nOn 11/10/26\nRef 528461234567\nNot You?';
const NOW = new Date('2026-11-21T10:00:00.000Z');

function fakeDeps(opts: { rule?: string; pushFails?: boolean } = {}) {
  const sms: Record<string, { status?: string; reason?: string | null }> = {};
  const txns = new Map<string, NewTransaction>();
  const pushes: unknown[] = [];
  let n = 0;
  const deps: IngestDeps = {
    insertSms: vi.fn(async () => {
      const id = `sms-${++n}`;
      sms[id] = {};
      return id;
    }),
    updateSms: vi.fn(async (id, patch) => {
      sms[id] = patch;
    }),
    getPayeeRule: vi.fn(async () => opts.rule ?? null),
    insertTransaction: vi.fn(async (row) => {
      if ([...txns.values()].some((t) => t.user_id === row.user_id && t.dedupe_key === row.dedupe_key)) return null;
      const id = `txn-${txns.size + 1}`;
      txns.set(id, row);
      return id;
    }),
    notify: vi.fn(async (_u, p) => {
      if (opts.pushFails) throw new Error('push down');
      pushes.push(p);
    }),
  };
  return { deps, sms, txns, pushes };
}

describe('processCapture', () => {
  it('saves a parsed SMS, categorises it and pushes', async () => {
    const { deps, sms, txns, pushes } = fakeDeps();
    const r = await processCapture(deps, { userId: 'u1', text: HDFC, receivedAt: '2026-11-21T09:59:00Z', now: NOW });
    expect(r.status).toBe('saved');
    const t = [...txns.values()][0];
    expect(t).toMatchObject({
      amount: 250,
      direction: 'debit',
      category: 'Food',
      merchant: 'Swiggy',
      dedupe_key: 'upi:528461234567:debit',
      occurred_at: '2026-11-21T09:59:00.000Z',
    });
    expect(sms['sms-1'].status).toBe('parsed');
    expect(pushes).toHaveLength(1);
  });

  it('marks the second copy of the same payment as duplicate', async () => {
    const { deps, sms, txns, pushes } = fakeDeps();
    await processCapture(deps, { userId: 'u1', text: HDFC, now: NOW });
    const r = await processCapture(deps, { userId: 'u1', text: HDFC, now: NOW });
    expect(r.status).toBe('duplicate');
    expect(txns.size).toBe(1);
    expect(sms['sms-2'].status).toBe('duplicate');
    expect(pushes).toHaveLength(1);
  });

  it("uses the owner's payee rule", async () => {
    const { deps, txns } = fakeDeps({ rule: 'Groceries' });
    await processCapture(deps, { userId: 'u1', text: HDFC, now: NOW });
    expect([...txns.values()][0].category).toBe('Groceries');
  });

  it('keeps ignored SMS with a reason and does not push', async () => {
    const { deps, sms, txns, pushes } = fakeDeps();
    const r = await processCapture(deps, { userId: 'u1', text: '123456 is your OTP for Rs 10 on your HDFC Bank card', now: NOW });
    expect(r).toEqual({ status: 'ignored', reason: 'otp' });
    expect(sms['sms-1']).toEqual({ status: 'ignored', reason: 'otp' });
    expect(txns.size).toBe(0);
    expect(pushes).toHaveLength(0);
  });

  const UNKNOWN = 'Sent Rs.120.00\nFrom HDFC Bank A/C *1234\nTo SHREE GANESH ENTERPRISES\nOn 11/10/26\nRef 528461239999';

  const QR = 'Sent Rs.40.00\nFrom HDFC Bank A/C *1234\nTo paytmqr2810050501@paytm\nOn 11/10/26\nRef 528461238888';

  it('asks the model only for readable unknown names, and uses a confident answer', async () => {
    const { deps, txns } = fakeDeps();
    deps.classify = vi.fn(async () => ({ category: 'Health', confidence: 0.82 }));
    await processCapture(deps, { userId: 'u1', text: UNKNOWN, now: NOW });
    expect([...txns.values()][0]).toMatchObject({ category: 'Health', category_source: 'model' });

    await processCapture(deps, { userId: 'u1', text: HDFC, now: NOW });
    expect(deps.classify).toHaveBeenCalledTimes(1); // Swiggy is known, model not asked
  });

  it('never asks the model about QR codes / IDs; they go to review', async () => {
    const { deps, txns, pushes } = fakeDeps();
    deps.classify = vi.fn(async () => ({ category: 'Food', confidence: 0.99 }));
    await processCapture(deps, { userId: 'u1', text: QR, now: NOW });
    expect(deps.classify).not.toHaveBeenCalled();
    expect([...txns.values()][0]).toMatchObject({ category: 'Other', category_source: 'unknown' });
    expect(pushes[0]).toMatchObject({ url: '/review' });
  });

  it('ignores a low-confidence answer, and the threshold is configurable', async () => {
    const a = fakeDeps();
    a.deps.classify = vi.fn(async () => ({ category: 'Health', confidence: 0.41 }));
    await processCapture(a.deps, { userId: 'u1', text: UNKNOWN, now: NOW });
    expect([...a.txns.values()][0]).toMatchObject({ category: 'Other', category_source: 'unknown' });

    const b = fakeDeps();
    b.deps.classify = vi.fn(async () => ({ category: 'Health', confidence: 0.41 }));
    await processCapture(b.deps, { userId: 'u1', text: UNKNOWN, now: NOW, minConfidence: 0.4 });
    expect([...b.txns.values()][0].category).toBe('Health');
  });

  it('keeps it for review when the model fails or answers nonsense', async () => {
    const a = fakeDeps();
    a.deps.classify = vi.fn(async () => {
      throw new Error('timeout');
    });
    expect((await processCapture(a.deps, { userId: 'u1', text: UNKNOWN, now: NOW })).status).toBe('saved');
    expect([...a.txns.values()][0]).toMatchObject({ category: 'Other', category_source: 'unknown' });

    const b = fakeDeps();
    b.deps.classify = vi.fn(async () => ({ category: 'Snacks', confidence: 0.99 }));
    await processCapture(b.deps, { userId: 'u1', text: UNKNOWN, now: NOW });
    expect([...b.txns.values()][0].category).toBe('Other');
  });

  it('drops personal messages without storing them', async () => {
    const { deps, sms } = fakeDeps();
    const r = await processCapture(deps, { userId: 'u1', text: 'Reached home, call you in 10 min', now: NOW });
    expect(r.status).toBe('ignored');
    expect(deps.insertSms).not.toHaveBeenCalled();
    expect(Object.keys(sms)).toHaveLength(0);
  });

  it('a failing push does not lose the transaction', async () => {
    const { deps, txns } = fakeDeps({ pushFails: true });
    const r = await processCapture(deps, { userId: 'u1', text: HDFC, now: NOW });
    expect(r.status).toBe('saved');
    expect(txns.size).toBe(1);
  });
});

describe('normaliseReceivedAt', () => {
  it('falls back to now for missing, invalid, far-future or very old times', () => {
    expect(normaliseReceivedAt(null, NOW)).toBe(NOW.toISOString());
    expect(normaliseReceivedAt('not a date', NOW)).toBe(NOW.toISOString());
    expect(normaliseReceivedAt('2026-11-22T10:00:00Z', NOW)).toBe(NOW.toISOString());
    expect(normaliseReceivedAt('2026-10-01T10:00:00Z', NOW)).toBe(NOW.toISOString());
  });
});

describe('formatPush', () => {
  const base = {
    amount: 1250.5,
    direction: 'debit',
    merchant: 'Swiggy',
    payee: 'SWIGGY',
    category: 'Food',
    category_source: 'merchant',
    bank: 'HDFC Bank',
    account: '1234',
  } as NewTransaction;

  it('speaks in Gullak’s voice: the fact in the title, a line and buttons below', () => {
    const p = formatPush(base, 'abc');
    expect(p.title).toBe('₹1,250.50 at Swiggy 🍔');
    expect(p.body.length).toBeGreaterThan(0);
    expect(p.url).toBe('/transaction?id=abc');
    expect(p.tag).toBe('abc');
    expect((p as { actions?: { title: string }[] }).actions?.map((a) => a.title)).toEqual(['Change category', 'My month']);
  });

  it('sends a new payee to Review', () => {
    const p = formatPush({ ...base, merchant: null, payee: 'Q482915273', category: 'Other', category_source: 'unknown' }, 'abc');
    expect(p.title).toBe('₹1,250.50 to Q482915273 🤔');
    expect(p.url).toBe('/review');
  });

  it('celebrates money in', () => {
    const p = formatPush({ ...base, direction: 'credit', merchant: 'ar03', category: 'Income', category_source: 'heuristic', amount: 10 }, 'x');
    expect(p.title).toBe('+₹10 from ar03 💰');
  });
});

describe('isBankSender', () => {
  it('accepts registered sender IDs', () => {
    for (const id of ['VM-HDFCBK', 'AD-AXISBK-S', 'VM-HDFCBN-S', 'AD-DCBBNK', 'JD-SBIUPI-T', 'vm-icicit']) {
      expect(isBankSender(id)).toBe(true);
    }
  });
  it('accepts IDs some phones show without the prefix, and bank short codes', () => {
    for (const id of ['HDFCBK', 'AXISBK', '56767', '575758']) expect(isBankSender(id)).toBe(true);
  });
  it('rejects phone numbers and names', () => {
    for (const id of ['+919876543210', '9876543210', '+91 98765 43210', 'Mom', 'Rahul', 'VM-', 'A-HDFCBK', '1234', '']) {
      expect(isBankSender(id)).toBe(false);
    }
  });
});

describe('never storing SMS text', () => {
  const NO_REF = 'Rs.120.00 debited from A/c XX1234 at CHAI POINT on 21-11-26. -Axis Bank';

  it('stores no SMS text anywhere, even for a saved payment', async () => {
    const { deps } = fakeDeps();
    await processCapture(deps, { userId: 'u1', text: HDFC, now: NOW });
    const stored = JSON.stringify([vi.mocked(deps.insertSms).mock.calls, vi.mocked(deps.updateSms).mock.calls, vi.mocked(deps.insertTransaction).mock.calls]);
    expect(stored).not.toContain('HDFC Bank A/C');
    expect(vi.mocked(deps.insertSms).mock.calls[0][0]).toEqual({ user_id: 'u1', received_at: NOW.toISOString() });
  });

  it('sends an unreadable bank SMS only to its owner, inside the notification', async () => {
    const { deps, sms, txns, pushes } = fakeDeps();
    const text = 'Rs.500 UPI mandate executed on HDFC Bank A/c XX1234';
    const r = await processCapture(deps, { userId: 'u1', text, now: NOW });
    expect(r.status).toBe('unrecognised');
    expect(txns.size).toBe(0);
    expect(sms['sms-1'].status).toBe('unrecognised');
    expect(pushes[0]).toMatchObject({ kind: 'unread-sms', url: '/add?sms=sms-1', sms: { id: 'sms-1', body: text } });
  });

  it('keeps two identical SMS without a reference at different times as two payments', async () => {
    const { deps, txns } = fakeDeps();
    await processCapture(deps, { userId: 'u1', text: NO_REF, receivedAt: '2026-11-21T09:00:00Z', now: NOW });
    await processCapture(deps, { userId: 'u1', text: NO_REF, receivedAt: '2026-11-21T09:40:00Z', now: NOW });
    expect(txns.size).toBe(2);
    // ...but the same SMS sent twice (a retry) stays one.
    await processCapture(deps, { userId: 'u1', text: NO_REF, receivedAt: '2026-11-21T09:40:00Z', now: NOW });
    expect(txns.size).toBe(2);
  });
});

describe('payments read on the phone (Android)', () => {
  it('parses on the phone into fields only, and the server saves them', async () => {
    const r = await parseCapture(HDFC, '2026-11-21T09:59:00.000Z');
    if (r.status !== 'ready') throw new Error('not parsed');
    expect(JSON.stringify(r.capture)).not.toContain('HDFC Bank A/C');
    const wire = validateCapture(JSON.parse(JSON.stringify(r.capture)));
    expect(wire).toEqual(r.capture);

    const { deps, txns } = fakeDeps();
    const saved = await processParsed(deps, { userId: 'u1', capture: wire!, now: NOW, trustDate: true });
    expect(saved.status).toBe('saved');
    expect([...txns.values()][0]).toMatchObject({ amount: 250, category: 'Food', payee_key: expect.any(String), dedupe_key: 'upi:528461234567:debit' });
  });

  it('rejects payloads it cannot trust', () => {
    const ok = { amount: 10, direction: 'debit', received_at: NOW.toISOString(), fingerprint: 'a'.repeat(64) };
    expect(validateCapture(ok)).not.toBeNull();
    for (const bad of [{ ...ok, amount: -1 }, { ...ok, amount: '10' }, { ...ok, direction: 'up' }, { ...ok, fingerprint: 'x' }, null, 'sms']) {
      expect(validateCapture(bad)).toBeNull();
    }
  });

  it('keeps the phone date for old SMS and does not buzz for them', async () => {
    const r = await parseCapture(HDFC, '2026-11-10T09:00:00.000Z');
    if (r.status !== 'ready') throw new Error('not parsed');
    const { deps, txns, pushes } = fakeDeps();
    await processParsed(deps, { userId: 'u1', capture: r.capture, now: NOW, trustDate: true });
    expect([...txns.values()][0].occurred_at).toBe('2026-11-10T09:00:00.000Z');
    expect(pushes).toHaveLength(0);
  });
});

describe('iPhone: personal messages are never read', () => {
  it('drops chats that mention a card or money, without storing anything', async () => {
    const { deps, sms, pushes } = fakeDeps();
    for (const text of ['Did you get the card I sent?', 'Paid you back for dinner, check UPI', 'Rs 500 for the movie tickets?']) {
      const r = await processCapture(deps, { userId: 'u1', text, now: NOW });
      expect(r.status).toBe('ignored');
    }
    expect(Object.keys(sms)).toHaveLength(0);
    expect(pushes).toHaveLength(0);
  });

  it('drops a message from a person when the Shortcut passes the sender', async () => {
    const { deps, txns } = fakeDeps();
    const r = await processCapture(deps, { userId: 'u1', text: HDFC, sender: '+91 98765 43210', now: NOW });
    expect(r.status).toBe('ignored');
    expect(txns.size).toBe(0);
    expect((await processCapture(deps, { userId: 'u1', text: HDFC, sender: 'VM-HDFCBK', now: NOW })).status).toBe('saved');
  });

  it('still reads a bank saved as a contact name', async () => {
    const { deps, txns } = fakeDeps();
    const r = await processCapture(deps, { userId: 'u1', text: HDFC, sender: 'HDFC Bank', now: NOW });
    expect(r.status).toBe('saved');
    expect(txns.size).toBe(1);
  });
});
