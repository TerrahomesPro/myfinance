// core/types — κοινοί τύποι (Deals.swift, LocalDate.swift, PlanBalance.swift).
export type SideRole = 'buyer' | 'seller' | 'tenant' | 'landlord';
export type DealStatus = 'draft' | 'active' | 'finalized' | 'cancelled';
export type FinanceDomain = 'personal' | 'business';
export type FlowKind = 'income' | 'expense';

/** Ημερομηνία Αθήνας `YYYY-MM-DD` (D-018). Η λεξικογραφική σύγκριση είναι και χρονολογική. */
export type LocalDate = string & { readonly __date: unique symbol };

export function localDate(s: string): LocalDate {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) throw new Error(`Μη έγκυρη ημερομηνία: ${s}.`);
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dim = [31, (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (mo < 1 || mo > 12 || d < 1 || d > dim[mo - 1]) throw new Error(`Μη έγκυρη ημερομηνία: ${s}.`);
  return s as LocalDate;
}

export const isDepositor = (s: SideRole) => s === 'buyer' || s === 'tenant';
export const SIDE_NAMES: Record<SideRole, string> = { buyer: 'Αγοραστής', seller: 'Πωλητής', tenant: 'Μισθωτής', landlord: 'Εκμισθωτής' };
