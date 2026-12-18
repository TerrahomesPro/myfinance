// DomainCore — Προκαταβολές (BR-DP-01..08)
// Η προκαταβολή είναι ποσό ΥΠΟ ΔΙΑΧΕΙΡΙΣΗ, όχι έσοδο. Το έσοδο προκύπτει μόνο από τον
// συμψηφισμό, ως είσπραξη αμοιβής της πλευράς του καταθέτη.

import MoneyKit

public enum DepositMovementKind: String, Sendable, Codable {
    case receipt                // παραλαβή (+)
    case offsetToFee            // συμψηφισμός με αμοιβή αγοραστή/μισθωτή (−)
    case refundForSeller        // επιστροφή στον αγοραστή για καταβολή στον πωλητή (−)
    case refundCancellation     // επιστροφή λόγω ακύρωσης (−)

    var isInflow: Bool { self == .receipt }
}

public struct DepositMovement: Equatable, Sendable, Codable {
    public let id: String
    public let kind: DepositMovementKind
    public let amount: Money                // πάντα > 0
    public let date: LocalDate
    public let targetSide: SideRole?        // μόνο για offsetToFee
    public let reversesID: String?

    public init(id: String, kind: DepositMovementKind, amount: Money, date: LocalDate,
                targetSide: SideRole? = nil, reversesID: String? = nil) {
        self.id = id; self.kind = kind; self.amount = amount; self.date = date
        self.targetSide = targetSide; self.reversesID = reversesID
    }

    /// Επίδραση στο διαθέσιμο υπόλοιπο (BR-DP-02).
    public var signedEffect: Money {
        let base = kind.isInflow ? amount : -amount
        return reversesID == nil ? base : -base
    }
}

public struct DepositLedger: Sendable {
    public let depositorSide: SideRole
    public private(set) var movements: [DepositMovement]
    public var isClosed: Bool

    public init(depositorSide: SideRole, movements: [DepositMovement] = [], isClosed: Bool = false) {
        self.depositorSide = depositorSide; self.movements = movements; self.isClosed = isClosed
    }

    public var available: Money { movements.map(\.signedEffect).sum() }

    public struct Totals: Equatable, Sendable {
        public var received = Money.zero, offset = Money.zero, refunded = Money.zero
    }

    /// Καθαρά σύνολα ανά είδος (αντιλογισμοί αφαιρούνται) — για αναφορές.
    public var totals: Totals {
        var t = Totals()
        for m in movements {
            let v = m.reversesID == nil ? m.amount : -m.amount
            switch m.kind {
            case .receipt: t.received += v
            case .offsetToFee: t.offset += v
            case .refundForSeller, .refundCancellation: t.refunded += v
            }
        }
        return t
    }

    /// Επικύρωση νέας κίνησης. `outstandingFeeOfDepositor` = ανεξόφλητη αμοιβή της πλευράς καταθέτη
    /// (nil αν δεν υπάρχει συμφωνημένη αμοιβή).
    public func validate(_ m: DepositMovement, dealStatus: DealStatus,
                         outstandingFeeOfDepositor: Money?) throws(DomainError) {
        guard m.amount.isPositive else { throw .invalidAmount }
        guard !isClosed else { throw .depositClosed }

        if let originalID = m.reversesID {
            guard let original = movements.first(where: { $0.id == originalID && $0.reversesID == nil }),
                  original.kind == m.kind, original.amount == m.amount, original.targetSide == m.targetSide
            else { throw .reversalMismatch }
            guard !movements.contains(where: { $0.reversesID == originalID }) else { throw .alreadyReversed }
            if m.kind == .receipt, m.amount > available { throw .reversalWouldMakeBalanceNegative }
            return
        }

        switch m.kind {
        case .receipt:
            return
        case .offsetToFee:
            guard m.targetSide == depositorSide else { throw .offsetWrongSide }
            guard let outstanding = outstandingFeeOfDepositor else { throw .offsetRequiresAgreedFee }
            guard m.amount <= available else {
                throw .depositInsufficientBalance(available: available, requested: m.amount)
            }
            guard m.amount <= outstanding else {
                throw .offsetExceedsOutstandingFee(outstanding: Money.max(outstanding, .zero), requested: m.amount)
            }
        case .refundForSeller, .refundCancellation:
            if m.kind == .refundCancellation, dealStatus != .cancelled {
                throw .refundOnCancellationRequiresCancelledDeal
            }
            guard m.amount <= available else {
                throw .depositInsufficientBalance(available: available, requested: m.amount)
            }
        }
    }

    /// Επικύρωση και προσθήκη. Ο πραγματικός μηχανισμός (Persistence) γράφει στο ίδιο transaction
    /// την κίνηση + (για συμψηφισμό) την είσπραξη αμοιβής + audit.
    public mutating func apply(_ m: DepositMovement, dealStatus: DealStatus,
                               outstandingFeeOfDepositor: Money?) throws(DomainError) {
        try validate(m, dealStatus: dealStatus, outstandingFeeOfDepositor: outstandingFeeOfDepositor)
        movements.append(m)
    }

    /// BR-DP-07
    public var canClose: Bool { available.isZero }
}
