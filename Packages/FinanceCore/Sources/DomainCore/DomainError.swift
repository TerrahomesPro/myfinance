// DomainCore — Σφάλματα επιχειρησιακής λογικής
// Κάθε σφάλμα έχει σταθερό τεχνικό κωδικό και ελληνικό μήνυμα για τον χρήστη.

import MoneyKit

public enum DomainError: Error, Equatable, Sendable {
    case money(MoneyError)
    case invalidDate(String)
    case invalidAmount
    // Αμοιβές / συνεργασίες
    case feeMustBePositive
    case collaborationExceedsAgentShare(agentShare: Money, requested: Money)
    case noRateForDate(agentID: String, date: LocalDate)
    case sideNotCompatibleWithDealType
    // Προκαταβολές
    case depositInsufficientBalance(available: Money, requested: Money)
    case offsetExceedsOutstandingFee(outstanding: Money, requested: Money)
    case offsetWrongSide
    case offsetRequiresAgreedFee
    case refundOnCancellationRequiresCancelledDeal
    case depositClosed
    case reversalMismatch
    case alreadyReversed
    case reversalWouldMakeBalanceNegative
    // Personal Finance
    case paymentExceedsRemaining(remaining: Money, requested: Money)
    case planItemCancelled
    case cannotCancelPartiallySettledPlan
    // Συναλλαγές / πινακάκια
    case unresolvedSubmissionConflicts([SideRole])
    case agentPayoutToOwnerNotAllowed
    case overcollectionNotAcknowledged(excess: Money)
    case invalidStatusTransition(from: DealStatus, to: DealStatus)

    public var code: String {
        switch self {
        case .money: "money"
        case .invalidDate: "invalid_date"
        case .invalidAmount: "invalid_amount"
        case .feeMustBePositive: "fee_must_be_positive"
        case .collaborationExceedsAgentShare: "collab_exceeds_agent_share"
        case .noRateForDate: "no_rate_for_date"
        case .sideNotCompatibleWithDealType: "side_not_compatible"
        case .depositInsufficientBalance: "deposit_insufficient_balance"
        case .offsetExceedsOutstandingFee: "offset_exceeds_outstanding"
        case .offsetWrongSide: "offset_wrong_side"
        case .offsetRequiresAgreedFee: "offset_requires_agreed_fee"
        case .refundOnCancellationRequiresCancelledDeal: "refund_cancellation_requires_cancelled"
        case .depositClosed: "deposit_closed"
        case .reversalMismatch: "reversal_mismatch"
        case .alreadyReversed: "already_reversed"
        case .reversalWouldMakeBalanceNegative: "reversal_negative_balance"
        case .paymentExceedsRemaining: "payment_exceeds_remaining"
        case .planItemCancelled: "plan_item_cancelled"
        case .cannotCancelPartiallySettledPlan: "cannot_cancel_settled_plan"
        case .unresolvedSubmissionConflicts: "unresolved_submission_conflicts"
        case .agentPayoutToOwnerNotAllowed: "payout_to_owner"
        case .overcollectionNotAcknowledged: "overcollection_not_acknowledged"
        case .invalidStatusTransition: "invalid_status_transition"
        }
    }

    /// Μήνυμα για τον χρήστη (ελληνικά).
    public var userMessage: String {
        switch self {
        case .money(let e): "Μη έγκυρο ποσό ή ποσοστό (\(e))."
        case .invalidDate(let s): "Μη έγκυρη ημερομηνία: \(s)."
        case .invalidAmount: "Το ποσό πρέπει να είναι μεγαλύτερο από μηδέν."
        case .feeMustBePositive: "Η αμοιβή πρέπει να είναι μεγαλύτερη από μηδέν."
        case let .collaborationExceedsAgentShare(share, req):
            "Η συνεργασία (\(req)) ξεπερνά το μερίδιο του agent για την πλευρά (\(share))."
        case let .noRateForDate(agent, date): "Δεν υπάρχει ποσοστό για τον agent \(agent) στις \(date)."
        case .sideNotCompatibleWithDealType: "Η πλευρά δεν αντιστοιχεί στον τύπο της συναλλαγής."
        case let .depositInsufficientBalance(av, req): "Το ποσό (\(req)) ξεπερνά το διαθέσιμο υπόλοιπο της προκαταβολής (\(av))."
        case let .offsetExceedsOutstandingFee(out, req): "Ο συμψηφισμός (\(req)) ξεπερνά την ανεξόφλητη αμοιβή (\(out))."
        case .offsetWrongSide: "Ο συμψηφισμός γίνεται μόνο με την αμοιβή του καταθέτη (αγοραστή/μισθωτή) της ίδιας συναλλαγής."
        case .offsetRequiresAgreedFee: "Δεν υπάρχει συμφωνημένη αμοιβή για συμψηφισμό."
        case .refundOnCancellationRequiresCancelledDeal: "Η επιστροφή λόγω ακύρωσης απαιτεί ακυρωμένη συναλλαγή."
        case .depositClosed: "Η προκαταβολή είναι κλειστή."
        case .reversalMismatch: "Ο αντιλογισμός πρέπει να αντιστοιχεί ακριβώς στην αρχική κίνηση."
        case .alreadyReversed: "Η κίνηση έχει ήδη αντιλογιστεί."
        case .reversalWouldMakeBalanceNegative: "Ο αντιλογισμός θα έκανε το υπόλοιπο αρνητικό."
        case let .paymentExceedsRemaining(rem, req): "Η πληρωμή (\(req)) ξεπερνά το υπόλοιπο (\(rem))."
        case .planItemCancelled: "Η προγραμματισμένη εγγραφή είναι ακυρωμένη."
        case .cannotCancelPartiallySettledPlan: "Δεν ακυρώνεται: υπάρχουν ήδη πληρωμές. Μειώστε το ποσό στο καταβληθέν."
        case .unresolvedSubmissionConflicts: "Υπάρχουν διαφορές με τα ήδη καταχωρημένα στοιχεία που χρειάζονται απόφαση."
        case .agentPayoutToOwnerNotAllowed: "Το μερίδιο του ιδιοκτήτη περνά στα προσωπικά με εσωτερική μεταφορά, όχι ως πληρωμή agent."
        case let .overcollectionNotAcknowledged(ex): "Η είσπραξη ξεπερνά τη συμφωνημένη αμοιβή κατά \(ex). Χρειάζεται επιβεβαίωση."
        case let .invalidStatusTransition(f, t): "Δεν επιτρέπεται η αλλαγή κατάστασης από «\(f)» σε «\(t)»."
        }
    }
}

/// Μετατροπή σφαλμάτων MoneyKit σε DomainError (typed throws).
@inline(__always)
func money<T>(_ body: () throws(MoneyError) -> T) throws(DomainError) -> T {
    do { return try body() } catch { throw .money(error) }
}
