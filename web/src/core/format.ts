// core/format — ελληνική μορφοποίηση (BR-M-05), ίδια με GreekFormat.swift.
import type { BasisPoints, Money } from './money';

function groupThousands(v: bigint): string {
  const d = v.toString();
  let out = '';
  for (let i = 0; i < d.length; i++) {
    if (i > 0 && (d.length - i) % 3 === 0) out += '.';
    out += d[i];
  }
  return out;
}

/** `1.234,56 €`, `-80,00 €`. */
export function formatMoney(m: Money): string {
  const neg = m < 0n;
  const mag = neg ? -m : m;
  const c = mag % 100n;
  return (neg ? '-' : '') + groupThousands(mag / 100n) + ',' + (c < 10n ? '0' : '') + c.toString() + ' €';
}

/** `60%`, `62,5%`, `33,33%`. */
export function formatPercent(rate: BasisPoints): string {
  const whole = Math.trunc(rate / 100);
  const frac = rate % 100;
  if (frac === 0) return `${whole}%`;
  if (frac % 10 === 0) return `${whole},${frac / 10}%`;
  return `${whole},${frac < 10 ? '0' : ''}${frac}%`;
}

/** Ποσοστό πριν από ποσό: `60% · 4.800,00 €`. */
export const formatShare = (rate: BasisPoints, amount: Money): string => `${formatPercent(rate)} · ${formatMoney(amount)}`;
