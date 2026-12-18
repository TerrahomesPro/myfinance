// core/deposits — προκαταβολές (BR-DP-01..08), ίδια λογική με Deposits.swift.
// Η προκαταβολή είναι ποσό ΥΠΟ ΔΙΑΧΕΙΡΙΣΗ, όχι έσοδο.
import { Errors } from './errors';
import { type Money, maxMoney, sum } from './money';
import type { DealStatus, LocalDate, SideRole } from './types';

export type DepositMovementKind = 'receipt' | 'offsetToFee' | 'refundForSeller' | 'refundCancellation';

export interface DepositMovement {
  id: string;
  kind: DepositMovementKind;
  amount: Money;              // πάντα > 0
  date: LocalDate;
  targetSide?: SideRole;      // μόνο για offsetToFee
  reversesId?: string;
}

/** BR-DP-02: επίδραση στο διαθέσιμο υπόλοιπο. */
export function signedEffect(m: DepositMovement): Money {
  const base = m.kind === 'receipt' ? m.amount : -m.amount;
  return m.reversesId === undefined ? base : -base;
}

export class DepositLedger {
  readonly movements: DepositMovement[];
  constructor(readonly depositorSide: SideRole, movements: DepositMovement[] = [], public isClosed = false) {
    this.movements = [...movements];
  }

  get available(): Money { return sum(this.movements.map(signedEffect)); }

  /** Καθαρά σύνολα ανά είδος (αντιλογισμοί αφαιρούνται). */
  get totals() {
    const t = { received: 0n, offset: 0n, refunded: 0n };
    for (const m of this.movements) {
      const v = m.reversesId === undefined ? m.amount : -m.amount;
      if (m.kind === 'receipt') t.received += v;
      else if (m.kind === 'offsetToFee') t.offset += v;
      else t.refunded += v;
    }
    return t;
  }

  validate(m: DepositMovement, dealStatus: DealStatus, outstandingFeeOfDepositor: Money | null): void {
    if (m.amount <= 0n) throw Errors.invalidAmount();
    if (this.isClosed) throw Errors.depositClosed();
    const available = this.available;

    if (m.reversesId !== undefined) {
      const o = this.movements.find((x) => x.id === m.reversesId && x.reversesId === undefined);
      if (!o || o.kind !== m.kind || o.amount !== m.amount || o.targetSide !== m.targetSide) throw Errors.reversalMismatch();
      if (this.movements.some((x) => x.reversesId === m.reversesId)) throw Errors.alreadyReversed();
      if (m.kind === 'receipt' && m.amount > available) throw Errors.reversalWouldMakeBalanceNegative();
      return;
    }
    switch (m.kind) {
      case 'receipt':
        return;
      case 'offsetToFee':
        if (m.targetSide !== this.depositorSide) throw Errors.offsetWrongSide();
        if (outstandingFeeOfDepositor === null) throw Errors.offsetRequiresAgreedFee();
        if (m.amount > available) throw Errors.depositInsufficientBalance(available, m.amount);
        if (m.amount > outstandingFeeOfDepositor) throw Errors.offsetExceedsOutstandingFee(maxMoney(outstandingFeeOfDepositor, 0n), m.amount);
        return;
      case 'refundForSeller':
      case 'refundCancellation':
        if (m.kind === 'refundCancellation' && dealStatus !== 'cancelled') throw Errors.refundOnCancellationRequiresCancelledDeal();
        if (m.amount > available) throw Errors.depositInsufficientBalance(available, m.amount);
    }
  }

  apply(m: DepositMovement, dealStatus: DealStatus, outstandingFeeOfDepositor: Money | null): void {
    this.validate(m, dealStatus, outstandingFeeOfDepositor);
    this.movements.push(m);
  }

  /** BR-DP-07 */
  get canClose(): boolean { return this.available === 0n; }
}
