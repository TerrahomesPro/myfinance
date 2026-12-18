// core/commission — αμοιβές, μερίδια, συνεργασίες, ΦΠΑ, εισπράξεις (Commission.swift).
// BR-FE-01..04, BR-CO-01..04, BR-EX-02..06, BR-RC-02/03.
import { Errors } from './errors';
import { type BasisPoints, type Money, GREEK_VAT, applyRate, complement, mulDivHalfUp } from './money';

export interface SideSplit {
  fee: Money;              // παραγωγή (καθαρό ποσό, Q-01)
  agentRate: BasisPoints;
  agentGross: Money;       // R(fee × rate)
  office: Money;           // fee − agentGross — δεν επηρεάζεται από συνεργασίες
  officeRate: BasisPoints;
  collaborations: Money;
  agentNet: Money;         // agentGross − collaborations
}

export function split(fee: Money, rate: BasisPoints, collaborations: Money = 0n): SideSplit {
  if (fee <= 0n) throw Errors.feeMustBePositive();
  if (collaborations < 0n) throw Errors.invalidAmount();
  const agentGross = applyRate(rate, fee);
  if (collaborations > agentGross) throw Errors.collaborationExceedsAgentShare(agentGross, collaborations);
  return { fee, agentRate: rate, agentGross, office: fee - agentGross, officeRate: complement(rate),
           collaborations, agentNet: agentGross - collaborations };
}

export interface VatBreakdown { inputMode: 'net' | 'total'; net: Money; rate: BasisPoints; vat: Money; total: Money }

/** BR-EX-02: ΦΠΑ = R(net × 24%), σύνολο = net + ΦΠΑ. */
export function vatFromNet(net: Money, rate: BasisPoints = GREEK_VAT): VatBreakdown {
  if (net < 0n) throw Errors.invalidAmount();
  const vat = applyRate(rate, net);
  return { inputMode: 'net', net, rate, vat, total: net + vat };
}

/** BR-EX-03: net = R(total × 10000 / (10000 + rate)), ΦΠΑ = total − net. */
export function vatFromTotal(total: Money, rate: BasisPoints = GREEK_VAT): VatBreakdown {
  if (total < 0n) throw Errors.invalidAmount();
  const net = mulDivHalfUp(total, 10_000n, BigInt(10_000 + rate));
  return { inputMode: 'total', net, rate, vat: total - net, total };
}
// BR-EX-06 (Q-01): η αμοιβή πινακίου είναι καθαρή· το EXTRA είναι ανεξάρτητο, χωρίς σύγκριση ή ειδοποίηση.

export type Assessment = { kind: 'withinFee'; remainingAfter: Money } | { kind: 'overcollection'; excess: Money };

/** BR-RC-02: ανεξόφλητο = fee − Σ εισπράξεων. */
export const outstanding = (fee: Money, received: Money): Money => fee - received;

export function assessReceipt(fee: Money, alreadyReceived: Money, newReceipt: Money): Assessment {
  if (newReceipt <= 0n) throw Errors.invalidAmount();
  const after = fee - alreadyReceived - newReceipt;
  return after < 0n ? { kind: 'overcollection', excess: -after } : { kind: 'withinFee', remainingAfter: after };
}

/** BR-RC-03 (Q-05): υπερείσπραξη επιτρέπεται μόνο με ρητή επιβεβαίωση. */
export function validateReceipt(fee: Money, alreadyReceived: Money, newReceipt: Money, overcollectionAcknowledged: boolean): Assessment {
  const r = assessReceipt(fee, alreadyReceived, newReceipt);
  if (r.kind === 'overcollection' && !overcollectionAcknowledged) throw Errors.overcollectionNotAcknowledged(r.excess);
  return r;
}
