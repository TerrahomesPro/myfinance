// core/money — μεταφορά του MoneyKit (Swift) σε TypeScript.
// BR-M-01: ποσά σε EUR ως ακέραια λεπτά. Χρησιμοποιείται ΜΟΝΟ bigint, ποτέ number, για ποσά.
// BR-M-02: ποσοστά σε basis points (6000 = 60,00%).
// BR-M-03: ROUND_HALF_UP μία φορά, με ακέραια αριθμητική.

/** Ποσό σε λεπτά του ευρώ. */
export type Money = bigint;

/** 999.999.999.999,99 € — ίδιο όριο με το Swift (Money.maxAbsolute). */
export const MAX_ABS: Money = 99_999_999_999_999n;
const INT64_MAX = 9_223_372_036_854_775_807n;

export class MoneyError extends Error {
  constructor(public readonly kind: 'overflow' | 'outOfRange' | 'negativeOperand' | 'invalidRate' | 'divisionByZero',
              detail?: string) {
    super(detail ? `${kind}: ${detail}` : kind);
    this.name = 'MoneyError';
  }
}

export const euros = (whole: bigint): Money => whole * 100n;

/** Επικύρωση ορίων για ποσά από τον χρήστη ή από parsing. */
export function validated(cents: bigint): Money {
  if (cents < -MAX_ABS || cents > MAX_ABS) throw new MoneyError('outOfRange');
  return cents;
}

export const sum = (xs: Iterable<Money>): Money => { let t = 0n; for (const x of xs) t += x; return t; };
export const minMoney = (a: Money, b: Money): Money => (a < b ? a : b);
export const maxMoney = (a: Money, b: Money): Money => (a < b ? b : a);

/** Basis points 0…10000. */
export type BasisPoints = number & { readonly __bp: unique symbol };

export function bp(value: number): BasisPoints {
  if (!Number.isInteger(value) || value < 0 || value > 10_000) throw new MoneyError('invalidRate', String(value));
  return value as BasisPoints;
}
export const FULL = bp(10_000);
export const GREEK_VAT = bp(2_400);
/** 100% − rate (BR-M-04). */
export const complement = (rate: BasisPoints): BasisPoints => bp(10_000 - rate);

/** R(a·b / c), half-up, για a ≥ 0, b ≥ 0, c > 0: (2ab + c) / (2c). Ίδια όρια Int64 με το Swift. */
export function mulDivHalfUp(a: bigint, b: bigint, c: bigint): bigint {
  if (c <= 0n) throw new MoneyError('divisionByZero');
  if (a < 0n || b < 0n) throw new MoneyError('negativeOperand');
  const num = 2n * a * b + c;
  if (num > INT64_MAX || 2n * c > INT64_MAX) throw new MoneyError('overflow');
  return num / (2n * c);
}

/** Ποσό × ποσοστό, στρογγυλεμένο στο λεπτό. Μόνο για ποσά ≥ 0. */
export const applyRate = (rate: BasisPoints, amount: Money): Money => mulDivHalfUp(amount, BigInt(rate), 10_000n);
