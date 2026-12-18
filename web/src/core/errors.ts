// core/errors — σφάλματα επιχειρησιακής λογικής με σταθερό κωδικό και ελληνικό μήνυμα (DomainError.swift).
import { formatMoney } from './format';
import type { Money } from './money';

export type DomainErrorCode =
  | 'invalid_amount' | 'fee_must_be_positive' | 'collab_exceeds_agent_share'
  | 'deposit_insufficient_balance' | 'offset_exceeds_outstanding' | 'offset_wrong_side'
  | 'offset_requires_agreed_fee' | 'refund_cancellation_requires_cancelled' | 'deposit_closed'
  | 'reversal_mismatch' | 'already_reversed' | 'reversal_negative_balance'
  | 'payment_exceeds_remaining' | 'plan_item_cancelled' | 'cannot_cancel_settled_plan'
  | 'overcollection_not_acknowledged';

export class DomainError extends Error {
  constructor(public readonly code: DomainErrorCode, message: string) {
    super(message);
    this.name = 'DomainError';
  }
}

const m = formatMoney;
export const Errors = {
  invalidAmount: () => new DomainError('invalid_amount', 'Το ποσό πρέπει να είναι μεγαλύτερο από μηδέν.'),
  feeMustBePositive: () => new DomainError('fee_must_be_positive', 'Η αμοιβή πρέπει να είναι μεγαλύτερη από μηδέν.'),
  collaborationExceedsAgentShare: (share: Money, req: Money) => new DomainError('collab_exceeds_agent_share',
    `Η συνεργασία (${m(req)}) ξεπερνά το μερίδιο του agent για την πλευρά (${m(share)}).`),
  depositInsufficientBalance: (av: Money, req: Money) => new DomainError('deposit_insufficient_balance',
    `Το ποσό (${m(req)}) ξεπερνά το διαθέσιμο υπόλοιπο της προκαταβολής (${m(av)}).`),
  offsetExceedsOutstandingFee: (out: Money, req: Money) => new DomainError('offset_exceeds_outstanding',
    `Ο συμψηφισμός (${m(req)}) ξεπερνά την ανεξόφλητη αμοιβή (${m(out)}).`),
  offsetWrongSide: () => new DomainError('offset_wrong_side',
    'Ο συμψηφισμός γίνεται μόνο με την αμοιβή του καταθέτη (αγοραστή/μισθωτή) της ίδιας συναλλαγής.'),
  offsetRequiresAgreedFee: () => new DomainError('offset_requires_agreed_fee', 'Δεν υπάρχει συμφωνημένη αμοιβή για συμψηφισμό.'),
  refundOnCancellationRequiresCancelledDeal: () => new DomainError('refund_cancellation_requires_cancelled',
    'Η επιστροφή λόγω ακύρωσης απαιτεί ακυρωμένη συναλλαγή.'),
  depositClosed: () => new DomainError('deposit_closed', 'Η προκαταβολή είναι κλειστή.'),
  reversalMismatch: () => new DomainError('reversal_mismatch', 'Ο αντιλογισμός πρέπει να αντιστοιχεί ακριβώς στην αρχική κίνηση.'),
  alreadyReversed: () => new DomainError('already_reversed', 'Η κίνηση έχει ήδη αντιλογιστεί.'),
  reversalWouldMakeBalanceNegative: () => new DomainError('reversal_negative_balance', 'Ο αντιλογισμός θα έκανε το υπόλοιπο αρνητικό.'),
  paymentExceedsRemaining: (rem: Money, req: Money) => new DomainError('payment_exceeds_remaining',
    `Η πληρωμή (${m(req)}) ξεπερνά το υπόλοιπο (${m(rem)}).`),
  planItemCancelled: () => new DomainError('plan_item_cancelled', 'Η προγραμματισμένη εγγραφή είναι ακυρωμένη.'),
  cannotCancelPartiallySettledPlan: () => new DomainError('cannot_cancel_settled_plan',
    'Δεν ακυρώνεται: υπάρχουν ήδη πληρωμές. Μειώστε το ποσό στο καταβληθέν.'),
  overcollectionNotAcknowledged: (ex: Money) => new DomainError('overcollection_not_acknowledged',
    `Η είσπραξη ξεπερνά τη συμφωνημένη αμοιβή κατά ${m(ex)}. Χρειάζεται επιβεβαίωση.`),
};
