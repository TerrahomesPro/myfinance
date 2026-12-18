// core/parser — ανάγνωση ποσών από κείμενο (BR-M-06), ίδια λογική με MoneyParser.swift.
// Τα αμφίσημα («4,000», «80.50») δεν μαντεύονται: επιστρέφονται ως ambiguous.
import { type Money, validated } from './money';

export type ParsedAmount =
  | { kind: 'amount'; value: Money }
  | { kind: 'ambiguous'; options: Money[] }
  | { kind: 'invalid' };

const INVALID: ParsedAmount = { kind: 'invalid' };
const isDigits = (s: string) => /^[0-9]*$/.test(s);

function toEuros(intDigits: string, decimals: string): ParsedAmount {
  if (!intDigits || !isDigits(intDigits) || decimals.length > 2 || !isDigits(decimals) || intDigits.length > 13) return INVALID;
  const frac = decimals === '' ? 0n : BigInt(decimals.length === 1 ? decimals + '0' : decimals);
  try { return { kind: 'amount', value: validated(BigInt(intDigits) * 100n + frac) }; } catch { return INVALID; }
}

function validGrouping(text: string, sep: string): boolean {
  const g = text.split(sep);
  if (g.length < 2 || g[0].length < 1 || g[0].length > 3) return false;
  return g.slice(1).every((x) => x.length === 3) && g.every(isDigits);
}

export function parseAmount(raw: string): ParsedAmount {
  let t = raw.toLowerCase();
  for (const tok of ['€', 'ευρώ', 'ευρω', 'eur', 'euro']) t = t.split(tok).join('');
  t = t.replace(/\s+/g, '');
  if (!t || !/^[0-9.,]+$/.test(t) || !/^[0-9]/.test(t)) return INVALID;
  const dots = (t.match(/\./g) ?? []).length;
  const commas = (t.match(/,/g) ?? []).length;

  if (!dots && !commas) return toEuros(t, '');
  if (dots && commas) {
    const ci = t.lastIndexOf(',');
    if (commas !== 1 || t.slice(ci).includes('.')) return INVALID;
    const ip = t.slice(0, ci), dp = t.slice(ci + 1);
    if (!validGrouping(ip, '.') || dp.length < 1 || dp.length > 2) return INVALID;
    return toEuros(ip.split('.').join(''), dp);
  }
  if (commas) {
    const parts = t.split(',');
    if (parts.length === 2 && parts[1].length >= 1 && parts[1].length <= 2 && parts[0]) return toEuros(parts[0], parts[1]);
    if (validGrouping(t, ',')) {
      const asThousands = toEuros(t.split(',').join(''), '');
      if (parts.length === 2 && asThousands.kind === 'amount') {
        const d = toEuros(parts[0], parts[1].slice(0, 2));
        if (d.kind === 'amount') return { kind: 'ambiguous', options: [asThousands.value, d.value] };
      }
      if (asThousands.kind === 'amount') return { kind: 'ambiguous', options: [asThousands.value] };
    }
    return INVALID;
  }
  if (validGrouping(t, '.')) return toEuros(t.split('.').join(''), '');
  const parts = t.split('.');
  if (parts.length === 2 && parts[1].length >= 1 && parts[1].length <= 2 && parts[0]) {
    const d = toEuros(parts[0], parts[1]);
    if (d.kind === 'amount') return { kind: 'ambiguous', options: [d.value] };
  }
  return INVALID;
}
