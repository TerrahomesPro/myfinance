// core/plan — προγραμματισμένα και τμηματικές πληρωμές/εισπράξεις (BR-PF-01..05), PlanBalance.swift.
import { Errors } from './errors';
import { type Money, sum } from './money';
import type { FinanceDomain, FlowKind, LocalDate } from './types';

export interface PlanPayment { id: string; amount: Money; date: LocalDate; reversesId?: string }
export type PlanStatus = 'open' | 'partiallySettled' | 'settled' | 'overdue' | 'cancelled';

const signed = (p: PlanPayment): Money => (p.reversesId === undefined ? p.amount : -p.amount);

export class PlanItem {
  readonly payments: PlanPayment[];
  constructor(readonly id: string, readonly domain: FinanceDomain, readonly kind: FlowKind, public amount: Money,
              readonly dueDate: LocalDate, payments: PlanPayment[] = [], private cancelled = false) {
    this.payments = [...payments];
  }
  get isCancelled() { return this.cancelled; }
  get settled(): Money { return sum(this.payments.map(signed)); }
  get remaining(): Money { return this.amount - this.settled; }

  /** BR-PF-04: υπολογίζεται, δεν αποθηκεύεται. */
  status(today: LocalDate): PlanStatus {
    if (this.cancelled) return 'cancelled';
    if (this.remaining === 0n) return 'settled';
    if (this.dueDate < today) return 'overdue';
    return this.settled === 0n ? 'open' : 'partiallySettled';
  }

  /** BR-PF-02/03: τμηματική πληρωμή χωρίς υπέρβαση υπολοίπου. */
  pay(p: PlanPayment): void {
    if (p.amount <= 0n) throw Errors.invalidAmount();
    if (p.reversesId !== undefined) {
      const o = this.payments.find((x) => x.id === p.reversesId && x.reversesId === undefined);
      if (!o || o.amount !== p.amount) throw Errors.reversalMismatch();
      if (this.payments.some((x) => x.reversesId === p.reversesId)) throw Errors.alreadyReversed();
    } else {
      if (this.cancelled) throw Errors.planItemCancelled();
      if (p.amount > this.remaining) throw Errors.paymentExceedsRemaining(this.remaining, p.amount);
    }
    this.payments.push(p);
  }

  /** BR-PF-05 */
  cancel(): void {
    if (this.settled !== 0n) throw Errors.cannotCancelPartiallySettledPlan();
    this.cancelled = true;
  }
}
