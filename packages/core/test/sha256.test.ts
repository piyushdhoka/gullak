import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { parseCapture, sha256Hex } from '../src/ingest-core.ts';
import { sha256Bytes } from '../src/sha256.ts';

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const KOTAK =
  'Sent Rs.1.00 from Kotak Bank A/c X1782 to PIYUSH VIJAY DHOKA on 06-12-26. UPI Ref 634071859073. Not done by you? Tap https://kotak.bank.in/KBANKT/Fraud';

describe('sha256Bytes', () => {
  it('matches Node for every padding boundary and non-ASCII text', () => {
    const inputs = ['', 'abc', '₹ 1,250 to Swiggy', 'x'.repeat(55), 'x'.repeat(56), 'x'.repeat(64), 'y'.repeat(1000), KOTAK];
    for (const s of inputs) {
      expect(hex(sha256Bytes(new TextEncoder().encode(s)))).toBe(createHash('sha256').update(s, 'utf8').digest('hex'));
    }
  });
});

describe('without crypto.subtle (Hermes, the Android app)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('sha256Hex gives the same hex as WebCrypto', async () => {
    const withSubtle = await sha256Hex(KOTAK);
    vi.stubGlobal('crypto', {});
    expect(await sha256Hex(KOTAK)).toBe(withSubtle);
  });

  it('a bank SMS is still read into a payment', async () => {
    vi.stubGlobal('crypto', {});
    const r = await parseCapture(KOTAK, '2026-12-06T11:40:00.000Z');
    expect(r).toMatchObject({ status: 'ready', capture: { amount: 1, direction: 'debit', bank: 'Kotak', upi_ref: '634071859073' } });
  });
});
