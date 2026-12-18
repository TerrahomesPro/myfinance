// DomainCore — Προγραμματισμένα και τμηματικές πληρωμές/εισπράξεις (BR-PF-01..05)

import MoneyKit

public enum FinanceDomain: String, Sendable, Codable { case personal, business }
public enum FlowKind: String, Sendable, Codable { case income, expense }

public struct PlanPayment: Equatable, Sendable, Codable {
    public let id: String
    public let amount: Money
    public let date: LocalDate
    public let reversesID: String?
    public init(id: String, amount: Money, date: LocalDate, reversesID: String? = nil) {
        self.id = id; self.amount = amount; self.date = date; self.reversesID = reversesID
    }
    public var signed: Money { reversesID == nil ? amount : -amount }
}

public struct PlanItem: Sendable {
    public enum Status: Equatable, Sendable { case open, partiallySettled, settled, overdue, cancelled }

    public let id: String
    public let domain: FinanceDomain
    public let kind: FlowKind
    public var amount: Money
    public let dueDate: LocalDate
    public private(set) var isCancelled: Bool
    public private(set) var payments: [PlanPayment]

    public init(id: String, domain: FinanceDomain, kind: FlowKind, amount: Money, dueDate: LocalDate,
                payments: [PlanPayment] = [], isCancelled: Bool = false) {
        self.id = id; self.domain = domain; self.kind = kind; self.amount = amount
        self.dueDate = dueDate; self.payments = payments; self.isCancelled = isCancelled
    }

    public var settled: Money { payments.map(\.signed).sum() }
    public var remaining: Money { amount - settled }

    /// BR-PF-04: υπολογίζεται, δεν αποθηκεύεται. `today` = σημερινή ημέρα Αθήνας από Clock.
    public func status(today: LocalDate) -> Status {
        if isCancelled { return .cancelled }
        if remaining.isZero { return .settled }
        if dueDate < today { return .overdue }
        return settled.isZero ? .open : .partiallySettled
    }

    /// BR-PF-02/03: τμηματική πληρωμή, χωρίς υπέρβαση υπολοίπου.
    public mutating func pay(_ p: PlanPayment) throws(DomainError) {
        guard p.amount.isPositive else { throw .invalidAmount }
        if let original = p.reversesID {
            guard let o = payments.first(where: { $0.id == original && $0.reversesID == nil }),
                  o.amount == p.amount else { throw .reversalMismatch }
            guard !payments.contains(where: { $0.reversesID == original }) else { throw .alreadyReversed }
        } else {
            guard !isCancelled else { throw .planItemCancelled }
            guard p.amount <= remaining else { throw .paymentExceedsRemaining(remaining: remaining, requested: p.amount) }
        }
        payments.append(p)
    }

    /// BR-PF-05
    public mutating func cancel() throws(DomainError) {
        guard settled.isZero else { throw .cannotCancelPartiallySettledPlan }
        isCancelled = true
    }
}
