// Δοκιμές του TypeScript πυρήνα. Ίδια σενάρια με το Swift FinanceCore (TEST_PLAN Α–Ζ, T-BL-*)
// και σύγκριση με τα διανύσματα που παρήγαγε ο Swift πυρήνας (D-024).
import { describe, expect, it } from 'vitest';
import vectors from './swift-vectors.json';
import {
  DepositLedger, DomainError, MAX_ABS, MoneyError, PlanItem, applyRate, bp, complement, formatMoney, formatPercent,
  formatShare, localDate, mulDivHalfUp, outstanding, parseAmount, split, validateReceipt, assessReceipt,
  vatFromNet, vatFromTotal, type Money,
} from '../src/core';

const eur = (n: number): Money => BigInt(n) * 100n;
const d = localDate;
const code = (f: () => unknown) => { try { f(); } catch (e) { return (e as DomainError).code ?? (e as MoneyError).kind; } return 'NO_ERROR'; };
const msg = (f: () => unknown) => { try { f(); } catch (e) { return (e as Error).message; } return 'NO_ERROR'; };

describe('Ισοδυναμία με τον Swift πυρήνα', () => {
  it(`split: ${vectors.split.length} περιπτώσεις`, () => {
    for (const [fee, rate, gross, office] of vectors.split as number[][]) {
      const s = split(BigInt(fee), bp(rate));
      expect([s.agentGross, s.office]).toEqual([BigInt(gross), BigInt(office)]);
    }
  });
  it(`ΦΠΑ: ${vectors.vat.length} περιπτώσεις`, () => {
    for (const [n, vat, netFromTotal] of vectors.vat as number[][]) {
      expect(vatFromNet(BigInt(n)).vat).toBe(BigInt(vat));
      expect(vatFromTotal(BigInt(n)).net).toBe(BigInt(netFromTotal));
    }
  });
  it(`μορφοποίηση: ${vectors.fmt.length} περιπτώσεις`, () => {
    for (const [c, ms, r, ps] of vectors.fmt as [number, string, number, string][]) {
      expect(formatMoney(BigInt(c))).toBe(ms);
      expect(formatPercent(bp(r))).toBe(ps);
    }
  });
});

describe('MoneyKit', () => {
  it('BR-M-03 half-up', () => {
    expect(mulDivHalfUp(5n, 5000n, 10000n)).toBe(3n);
    expect(mulDivHalfUp(400000n, 6000n, 10000n)).toBe(240000n);
    expect(mulDivHalfUp(2n, 2400n, 10000n)).toBe(0n);
    expect(mulDivHalfUp(3n, 2400n, 10000n)).toBe(1n);
    expect(mulDivHalfUp(0n, 6000n, 10000n)).toBe(0n);
  });
  it('BR-M-03 σφάλματα', () => {
    expect(code(() => mulDivHalfUp(-1n, 1n, 1n))).toBe('negativeOperand');
    expect(code(() => mulDivHalfUp(1n, 1n, 0n))).toBe('divisionByZero');
    expect(code(() => mulDivHalfUp(9_223_372_036_854_775_807n, 2n, 1n))).toBe('overflow');
  });
  it('T-BL-08 μέγιστο ποσό × 100%', () => expect(applyRate(bp(10000), MAX_ABS)).toBe(MAX_ABS));
  it('BR-M-02 όρια ποσοστού', () => {
    expect(code(() => bp(10001))).toBe('invalidRate');
    expect(code(() => bp(-1))).toBe('invalidRate');
    expect(code(() => bp(60.5))).toBe('invalidRate');
    expect(complement(bp(6000))).toBe(4000);
  });
  it('BR-M-05 μορφή', () => {
    expect(formatMoney(480000n)).toBe('4.800,00 €');
    expect(formatMoney(5n)).toBe('0,05 €');
    expect(formatMoney(-8000n)).toBe('-80,00 €');
    expect(formatMoney(123456789n)).toBe('1.234.567,89 €');
    expect(formatMoney(0n)).toBe('0,00 €');
    expect(formatPercent(bp(6250))).toBe('62,5%');
    expect(formatPercent(bp(3333))).toBe('33,33%');
    expect(formatPercent(bp(1205))).toBe('12,05%');
    expect(formatShare(bp(6000), 480000n)).toBe('60% · 4.800,00 €');
  });
  it.each([
    ['4000', { kind: 'amount', value: 400000n }], ['4.000', { kind: 'amount', value: 400000n }],
    ['4000€', { kind: 'amount', value: 400000n }], ['4.000 €', { kind: 'amount', value: 400000n }],
    ['80 ευρώ', { kind: 'amount', value: 8000n }], ['4.000,50', { kind: 'amount', value: 400050n }],
    ['4000,5', { kind: 'amount', value: 400050n }], ['1.234.567,89', { kind: 'amount', value: 123456789n }],
    ['4,000', { kind: 'ambiguous', options: [400000n, 400n] }], ['80.50', { kind: 'ambiguous', options: [8050n] }],
    ['', { kind: 'invalid' }], ['-80', { kind: 'invalid' }], ['abc', { kind: 'invalid' }],
    ['4.00.0', { kind: 'invalid' }], ['4,000,50', { kind: 'invalid' }],
  ] as const)('BR-M-06 ανάγνωση «%s»', (input, expected) => expect(parseAmount(input)).toEqual(expected));
});

describe('Σενάρια Α–Ζ (μέρος πυρήνα)', () => {
  it('Α — ένας agent, δύο πλευρές 4.000 + 4.000, 60%', () => {
    const a = split(eur(4000), bp(6000)), b = split(eur(4000), bp(6000));
    expect(a.agentGross + b.agentGross).toBe(eur(4800));
    expect(a.office + b.office).toBe(eur(3200));
    expect(formatShare(bp(6000), a.agentGross + b.agentGross)).toBe('60% · 4.800,00 €');
    expect(formatShare(a.officeRate, a.office + b.office)).toBe('40% · 3.200,00 €');
  });
  it('Γ — συνεργασία μειώνει μόνο το μερίδιο agent', () => {
    const s = split(eur(4000), bp(6000), eur(1000));
    expect([s.agentGross, s.agentNet, s.office]).toEqual([eur(2400), eur(1400), eur(1600)]);
    expect(code(() => split(eur(4000), bp(6000), eur(2500)))).toBe('collab_exceeds_agent_share');
  });
  it('Ε — προκαταβολή 5.000: συμψηφισμός 4.000, επιστροφή 1.000', () => {
    const l = new DepositLedger('buyer');
    let received = 0n; const fee = eur(4000);
    l.apply({ id: 'm1', kind: 'receipt', amount: eur(5000), date: d('2026-12-10') }, 'active', fee - received);
    l.apply({ id: 'm2', kind: 'offsetToFee', amount: eur(4000), date: d('2026-12-20'), targetSide: 'buyer' }, 'active', fee - received);
    received += eur(4000);
    l.apply({ id: 'm3', kind: 'refundForSeller', amount: eur(1000), date: d('2026-12-21') }, 'active', fee - received);
    expect(l.available).toBe(0n);
    expect(l.canClose).toBe(true);
    expect(l.totals).toEqual({ received: eur(5000), offset: eur(4000), refunded: eur(1000) });
    expect(outstanding(fee, received)).toBe(0n);
  });
  it('Ε (αρνητικά)', () => {
    const l = new DepositLedger('buyer');
    l.apply({ id: 'm1', kind: 'receipt', amount: eur(5000), date: d('2026-12-10') }, 'active', eur(4000));
    l.apply({ id: 'm2', kind: 'offsetToFee', amount: eur(4000), date: d('2026-12-20'), targetSide: 'buyer' }, 'active', eur(4000));
    expect(code(() => l.validate({ id: 'x', kind: 'offsetToFee', amount: eur(1000), date: d('2026-12-21'), targetSide: 'buyer' }, 'active', 0n))).toBe('offset_exceeds_outstanding');
    expect(msg(() => l.validate({ id: 'x', kind: 'refundForSeller', amount: 100100n, date: d('2026-12-21') }, 'active', 0n)))
      .toBe('Το ποσό (1.001,00 €) ξεπερνά το διαθέσιμο υπόλοιπο της προκαταβολής (1.000,00 €).');
    expect(code(() => l.validate({ id: 'x', kind: 'refundCancellation', amount: eur(100), date: d('2026-12-21') }, 'active', 0n))).toBe('refund_cancellation_requires_cancelled');
    expect(code(() => l.validate({ id: 'x', kind: 'offsetToFee', amount: eur(100), date: d('2026-12-21'), targetSide: 'seller' }, 'active', eur(4000)))).toBe('offset_wrong_side');
    expect(l.canClose).toBe(false);
  });
  it('ΣΤ — ΦΠΑ 24%: 1.000 ⇄ 1.240 και οριακές τιμές', () => {
    expect(vatFromNet(eur(1000))).toMatchObject({ vat: eur(240), total: eur(1240) });
    expect(vatFromTotal(eur(1240))).toMatchObject({ net: eur(1000), vat: eur(240) });
    for (const [input, fromTotal, net, vat, total] of [[10000n, true, 8065n, 1935n, 10000n], [1n, true, 1n, 0n, 1n],
      [124n, true, 100n, 24n, 124n], [2n, false, 2n, 0n, 2n], [3n, false, 3n, 1n, 4n]] as const) {
      const v = fromTotal ? vatFromTotal(input) : vatFromNet(input);
      expect([v.net, v.vat, v.total]).toEqual([net, vat, total]);
    }
  });
  it('Ζ — προγραμματισμένο 1.000, πληρωμές 300 + 200 ⇒ 500', () => {
    const p = new PlanItem('p1', 'personal', 'expense', eur(1000), d('2026-12-31'));
    p.pay({ id: 'm1', amount: eur(300), date: d('2026-12-01') });
    p.pay({ id: 'm2', amount: eur(200), date: d('2026-12-05') });
    expect(p.remaining).toBe(eur(500));
    expect(p.status(d('2026-12-18'))).toBe('partiallySettled');
    expect(code(() => p.pay({ id: 'm3', amount: eur(600), date: d('2026-12-06') }))).toBe('payment_exceeds_remaining');
    p.pay({ id: 'm2r', amount: eur(200), date: d('2026-12-07'), reversesId: 'm2' });
    expect(p.remaining).toBe(eur(700));
    expect(code(() => p.pay({ id: 'm2r2', amount: eur(200), date: d('2026-12-07'), reversesId: 'm2' }))).toBe('already_reversed');
    p.pay({ id: 'm4', amount: eur(700), date: d('2026-12-08') });
    expect(p.status(d('2027-01-15'))).toBe('settled');
  });
});

describe('Οριακές περιπτώσεις', () => {
  it('T-BL-07 0,05 € × 50%', () => expect(split(5n, bp(5000))).toMatchObject({ agentGross: 3n, office: 2n }));
  it('T-BL-16 υπερείσπραξη μόνο με επιβεβαίωση (Q-05)', () => {
    expect(code(() => validateReceipt(eur(4000), eur(4000), eur(200), false))).toBe('overcollection_not_acknowledged');
    expect(validateReceipt(eur(4000), eur(4000), eur(200), true)).toEqual({ kind: 'overcollection', excess: eur(200) });
    expect(assessReceipt(eur(4000), eur(1000), eur(500))).toEqual({ kind: 'withinFee', remainingAfter: eur(2500) });
  });
  it('T-BL-17 αντιλογισμοί προκαταβολής', () => {
    const l = new DepositLedger('buyer');
    l.apply({ id: 'r', kind: 'receipt', amount: eur(5000), date: d('2026-12-10') }, 'active', eur(4000));
    l.apply({ id: 'o', kind: 'offsetToFee', amount: eur(4000), date: d('2026-12-11'), targetSide: 'buyer' }, 'active', eur(4000));
    expect(code(() => l.validate({ id: 'rr', kind: 'receipt', amount: eur(5000), date: d('2026-12-12'), reversesId: 'r' }, 'active', 0n))).toBe('reversal_negative_balance');
    expect(code(() => l.validate({ id: 'or', kind: 'offsetToFee', amount: eur(100), date: d('2026-12-12'), targetSide: 'buyer', reversesId: 'o' }, 'active', 0n))).toBe('reversal_mismatch');
    l.apply({ id: 'or', kind: 'offsetToFee', amount: eur(4000), date: d('2026-12-12'), targetSide: 'buyer', reversesId: 'o' }, 'active', 0n);
    expect(l.available).toBe(eur(5000));
    expect(code(() => l.validate({ id: 'or2', kind: 'offsetToFee', amount: eur(4000), date: d('2026-12-12'), targetSide: 'buyer', reversesId: 'o' }, 'active', 0n))).toBe('already_reversed');
  });
  it('Ακύρωση: επιστροφή μόνο σε ακυρωμένη', () => {
    const l = new DepositLedger('tenant');
    l.apply({ id: 'r', kind: 'receipt', amount: eur(800), date: d('2026-12-10') }, 'active', null);
    l.apply({ id: 'c', kind: 'refundCancellation', amount: eur(800), date: d('2026-12-12') }, 'cancelled', null);
    expect(l.available).toBe(0n);
  });
  it('Ημερομηνίες', () => {
    expect(() => d('2026-02-29')).toThrow();
    expect(d('2028-02-29')).toBe('2028-02-29');
    expect(() => d('2026-13-01')).toThrow();
  });
  it('Ιδιότητα: agentGross + office == fee, 0 ≤ agentGross ≤ fee (20.000 τυχαίες)', () => {
    let s = 2026n;
    const r = () => { s = (s * 6364136223846793005n + 1442695040888963407n) & ((1n << 64n) - 1n); return s >> 11n; };
    for (let i = 0; i < 20000; i++) {
      const fee = (r() % MAX_ABS) + 1n, rate = bp(Number(r() % 10001n));
      const x = split(fee, rate);
      expect(x.agentGross + x.office === fee && x.agentGross >= 0n && x.agentGross <= fee).toBe(true);
    }
  });
});
