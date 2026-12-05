// Runs on the laptop only: a made-up inbox, in-memory storage and a fake server. No real SMS, no network.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, string>();
const inbox: { address: string; body: string; date: number }[] = [];
const invoke = vi.fn();

vi.mock('react-native', () => ({ Platform: { OS: 'android' }, PermissionsAndroid: {} }));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (k: string) => store.get(k) ?? null,
    setItem: async (k: string, v: string) => void store.set(k, v),
  },
}));
vi.mock('../../modules/sms-inbox', () => ({
  SmsInbox: {
    readInbox: async (since: number, limit: number) => inbox.filter((m) => m.date >= since).slice(0, limit),
  },
}));
vi.mock('./api', () => ({ supabase: { functions: { invoke } } }));
const unread: { id: string; body: string }[] = [];
vi.mock('./local-sms', () => ({ saveUnread: async (items: { id: string; body: string }[]) => void unread.push(...items) }));

const { smsMark, startSms, syncSms } = await import('./sms');

const NOW = Date.UTC(2026, 10, 23, 12);
const DAY = 86_400_000;
const debit = (n: number) => `Sent Rs.${n}.00 From HDFC Bank A/C *1234 To SWIGGY On 23/11/26 Ref 5284612345${n}`;

type Sent = { captures: Record<string, unknown>[] };
/** What the fake server was sent: the payments, one list per request. */
const sent = () => invoke.mock.calls.map((call) => (call[1] as { body: Sent }).body.captures);
const zero = { sent: 0, saved: 0, duplicate: 0, unread: 0, payments: [] };

beforeEach(() => {
  store.clear();
  inbox.length = 0;
  unread.length = 0;
  invoke.mockReset();
  invoke.mockImplementation(async (_fn: string, { body }: { body: Sent }) => ({
    data: { saved: body.captures.length, duplicate: 0, results: [] },
    error: null,
  }));
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
});

describe('SMS capture from now on', () => {
  it('reads nothing until it is turned on', async () => {
    inbox.push({ address: 'VM-HDFCBK', body: debit(10), date: NOW - DAY });
    expect(await syncSms('u1')).toEqual(zero);
    expect(invoke).not.toHaveBeenCalled();
    expect(await smsMark('u1')).toBeNull();
  });

  it('never sends SMS that were on the phone before turning it on', async () => {
    inbox.push({ address: 'VM-HDFCBK', body: debit(10), date: NOW - 60_000 });
    await startSms('u1');
    expect(await syncSms('u1')).toEqual(zero);
    expect(invoke).not.toHaveBeenCalled();
  });

  it('sends only new bank payment SMS, never personal ones, and moves the mark', async () => {
    await startSms('u1');
    inbox.push(
      { address: 'VM-HDFCBK', body: debit(20), date: NOW + 1_000 },
      { address: '+919876543210', body: 'Paid you Rs.500 for dinner', date: NOW + 2_000 },
      { address: 'AD-AXISBK-S', body: 'Your OTP is 1234. Do not share.', date: NOW + 3_000 },
    );
    expect(await syncSms('u1')).toMatchObject({ sent: 1, saved: 1, duplicate: 0 });
    expect(sent()).toEqual([[expect.objectContaining({ amount: 20, direction: 'debit', received_at: new Date(NOW + 1_000).toISOString() })]]);
    // The SMS text itself never leaves the phone.
    expect(JSON.stringify(invoke.mock.calls)).not.toContain('HDFC Bank A/C');
    expect(await smsMark('u1')).toBe(NOW + 3_000);

    // Opening the app again sends nothing twice.
    invoke.mockClear();
    expect(await syncSms('u1')).toEqual(zero);
    expect(invoke).not.toHaveBeenCalled();
  });

  it('keeps the real date of SMS from days the app was not opened', async () => {
    await startSms('u1');
    inbox.push({ address: 'VM-HDFCBK', body: debit(30), date: NOW + 1_000 });
    vi.setSystemTime(NOW + 5 * DAY);
    await syncSms('u1');
    expect(sent()[0][0]).toMatchObject({ amount: 30, received_at: new Date(NOW + 1_000).toISOString() });
  });

  it('keeps bank SMS it cannot read on the phone only', async () => {
    await startSms('u1');
    inbox.push({ address: 'VM-HDFCBK', body: 'Your A/c XX1234 has been debited for an e-mandate. -HDFC Bank', date: NOW + 1_000 });
    expect(await syncSms('u1')).toMatchObject({ sent: 0, unread: 1 });
    expect(invoke).not.toHaveBeenCalled();
    expect(unread[0].body).toContain('e-mandate');
  });

  it('does not skip a second SMS in the same millisecond', async () => {
    await startSms('u1');
    inbox.push({ address: 'VM-HDFCBK', body: debit(60), date: NOW + 1_000 });
    await syncSms('u1');
    inbox.push({ address: 'AD-AXISBK', body: debit(61), date: NOW + 1_000 });
    await syncSms('u1');
    expect(sent().flat().map((c) => c.amount)).toEqual([60, 61]);
  });

  it('stops at the failed batch so the next open retries it', async () => {
    await startSms('u1');
    inbox.push({ address: 'VM-HDFCBK', body: debit(50), date: NOW + 1_000 });
    invoke.mockResolvedValueOnce({ data: null, error: new Error('offline') });
    await expect(syncSms('u1')).rejects.toThrow('offline');
    expect(await smsMark('u1')).toBe(NOW);
    expect(await syncSms('u1')).toMatchObject({ sent: 1, saved: 1, duplicate: 0 });
  });

  it('keeps each account separate', async () => {
    await startSms('u1');
    expect(await smsMark('u2')).toBeNull();
  });
});
