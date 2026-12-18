// DomainCore — Αμοιβές, μερίδια, συνεργασίες, ΦΠΑ, εισπράξεις
// BR-FE-01..04, BR-CO-01..04, BR-EX-02..06, BR-RC-02/03

import MoneyKit

/// Οικονομικά μίας πλευράς.
public struct SideSplit: Equatable, Sendable {
    public let fee: Money               // παραγωγή (καθαρό ποσό, Q-01)
    public let agentRate: BasisPoints
    public let agentGross: Money        // R(fee × rate)
    public let office: Money            // fee − agentGross — ΔΕΝ επηρεάζεται από συνεργασίες
    public let collaborations: Money
    public let agentNet: Money          // agentGross − collaborations

    public var officeRate: BasisPoints { agentRate.complement }
}

public enum CommissionCalculator {
    public static func split(fee: Money, rate: BasisPoints, collaborations: Money = .zero) throws(DomainError) -> SideSplit {
        guard fee.isPositive else { throw .feeMustBePositive }
        guard !collaborations.isNegative else { throw .invalidAmount }
        let agentGross = try money { () throws(MoneyError) in try Rounding.apply(rate, to: fee) }
        guard collaborations <= agentGross else {
            throw .collaborationExceedsAgentShare(agentShare: agentGross, requested: collaborations)
        }
        return SideSplit(fee: fee, agentRate: rate, agentGross: agentGross,
                         office: fee - agentGross,                 // BR-M-04
                         collaborations: collaborations, agentNet: agentGross - collaborations)
    }

    /// Έλεγχος πριν από νέα συνεργασία σε πλευρά (BR-CO-03).
    public static func validateNewCollaboration(_ amount: Money, on side: DealSide) throws(DomainError) {
        guard amount.isPositive else { throw .invalidAmount }
        guard case .agreed(let fee) = side.fee, let rate = side.agentRate else { throw .offsetRequiresAgreedFee }
        _ = try split(fee: fee, rate: rate, collaborations: side.collaborations + amount)
    }
}

// MARK: - ΦΠΑ / EXTRA

public struct VatBreakdown: Equatable, Sendable {
    public enum InputMode: String, Sendable { case net, total }
    public let inputMode: InputMode
    public let net: Money
    public let rate: BasisPoints
    public let vat: Money
    public let total: Money
}

public enum VAT {
    /// BR-EX-02: ΦΠΑ = R(net × 24%), σύνολο = net + ΦΠΑ.
    public static func fromNet(_ net: Money, rate: BasisPoints = .greekStandardVAT) throws(DomainError) -> VatBreakdown {
        guard !net.isNegative else { throw .invalidAmount }
        let vat = try money { () throws(MoneyError) in try Rounding.apply(rate, to: net) }
        return VatBreakdown(inputMode: .net, net: net, rate: rate, vat: vat, total: net + vat)
    }

    /// BR-EX-03: net = R(total × 10000 / (10000 + rate)), ΦΠΑ = total − net.
    public static func fromTotal(_ total: Money, rate: BasisPoints = .greekStandardVAT) throws(DomainError) -> VatBreakdown {
        guard !total.isNegative else { throw .invalidAmount }
        let netCents = try money { () throws(MoneyError) in
            try Rounding.mulDivHalfUp(total.cents, 10_000, Int64(10_000 + rate.value))
        }
        let net = Money(cents: netCents)
        return VatBreakdown(inputMode: .total, net: net, rate: rate, vat: total - net, total: total)
    }
    // BR-EX-06 (Q-01): η αμοιβή πινακίου είναι καθαρή και η παραγωγή υπολογίζεται ΜΟΝΟ από αυτήν.
    // Το EXTRA είναι ανεξάρτητο· δεν γίνεται σύγκριση ούτε ειδοποίηση όταν διαφέρει (οδηγία ιδιοκτήτη).
}

// MARK: - Εισπράξεις αμοιβών

public enum FeeCollection {
    public enum Assessment: Equatable, Sendable {
        case withinFee(remainingAfter: Money)
        /// Q-05: επιτρέπεται, αλλά μόνο με ρητή επιβεβαίωση του χρήστη.
        case overcollection(excess: Money)
    }

    /// BR-RC-02: ανεξόφλητο = fee − Σ εισπράξεων (μπορεί να είναι αρνητικό = υπερείσπραξη).
    public static func outstanding(fee: Money, received: Money) -> Money { fee - received }

    public static func assess(fee: Money, alreadyReceived: Money, newReceipt: Money) throws(DomainError) -> Assessment {
        guard newReceipt.isPositive else { throw .invalidAmount }
        let after = fee - alreadyReceived - newReceipt
        return after.isNegative ? .overcollection(excess: -after) : .withinFee(remainingAfter: after)
    }

    /// BR-RC-03 (εγκρίθηκε Q-05): υπερείσπραξη μόνο με επιβεβαίωση.
    public static func validate(fee: Money, alreadyReceived: Money, newReceipt: Money,
                                overcollectionAcknowledged: Bool) throws(DomainError) -> Assessment {
        let result = try assess(fee: fee, alreadyReceived: alreadyReceived, newReceipt: newReceipt)
        if case .overcollection(let excess) = result, !overcollectionAcknowledged {
            throw .overcollectionNotAcknowledged(excess: excess)
        }
        return result
    }
}
