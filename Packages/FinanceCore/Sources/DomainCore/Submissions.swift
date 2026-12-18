// DomainCore — Πινακάκια Viber: αντιστοίχιση και εφαρμογή δηλώσεων (BR-VB-01..07)
// Το matcher ΔΕΝ αποφασίζει ποτέ. Επιστρέφει υποψήφιες με αιτιολόγηση· ο χρήστης επιλέγει.
// Η παραγωγή διαβάζεται μόνο από τις πλευρές της συναλλαγής, άρα δεύτερο πινακάκι με
// ίδια δήλωση δεν προσθέτει τίποτα (matchedExisting).

import MoneyKit

/// Τι δηλώνει ένα πινακάκι για μία πλευρά.
public struct SideClaim: Equatable, Sendable, Codable {
    public let role: SideRole
    public let agentID: String?
    public let fee: Money?
    public init(role: SideRole, agentID: String?, fee: Money?) {
        self.role = role; self.agentID = agentID; self.fee = fee
    }
}

public struct ParsedSubmission: Equatable, Sendable, Codable {
    public var dealType: DealType
    public var propertyCode: String?
    public var address: String?
    public var closingDate: LocalDate?
    public var buyerOrTenantName: String?
    public var ownerName: String?
    public var claims: [SideClaim]
    public init(dealType: DealType, propertyCode: String? = nil, address: String? = nil,
                closingDate: LocalDate? = nil, buyerOrTenantName: String? = nil, ownerName: String? = nil,
                claims: [SideClaim]) {
        self.dealType = dealType; self.propertyCode = propertyCode; self.address = address
        self.closingDate = closingDate; self.buyerOrTenantName = buyerOrTenantName
        self.ownerName = ownerName; self.claims = claims
    }
}

// MARK: - Matching

public struct MatchCandidate: Equatable, Sendable {
    public enum Signal: String, Sendable { case propertyCode, sameClosingDate, nearClosingDate, address, buyer, owner, sameType }
    public let dealID: String
    public let score: Int
    public let signals: [Signal]
    /// BR-VB-03: χωρίς κωδικό ακινήτου και ημερομηνία, η αντιστοίχιση είναι αδύναμη.
    public var isLowConfidence: Bool {
        !signals.contains(.propertyCode) && !signals.contains(.sameClosingDate) && !signals.contains(.nearClosingDate)
    }
    /// Μπορεί να εμφανιστεί πρώτη/προτεινόμενη — ΠΟΤΕ να συνδεθεί αυτόματα.
    public var isSuggested: Bool { score >= 70 && !isLowConfidence }
}

public enum SubmissionMatcher {
    public static let strongMatchThreshold = 70

    public static func candidates(for s: ParsedSubmission, in deals: [Deal]) -> [MatchCandidate] {
        deals.compactMap { deal -> MatchCandidate? in
            guard deal.status != .cancelled, deal.type == s.dealType else { return nil }
            var score = 5
            var signals: [MatchCandidate.Signal] = [.sameType]
            if let a = s.propertyCode.map(GreekText.normalize), !a.isEmpty,
               let b = deal.propertyCode.map(GreekText.normalize), a == b {
                score += 50; signals.append(.propertyCode)
            }
            if let d = s.closingDate {
                let diff = abs(d.days(to: deal.closingDate))
                if diff == 0 { score += 20; signals.append(.sameClosingDate) }
                else if diff <= 7 { score += 10; signals.append(.nearClosingDate) }
            }
            if let a = s.address, let b = deal.address, GreekText.similarityPercent(a, b) >= 85 {
                score += 15; signals.append(.address)
            }
            if let a = s.buyerOrTenantName, let b = deal.buyerOrTenantName,
               GreekText.normalize(a) == GreekText.normalize(b) { score += 10; signals.append(.buyer) }
            if let a = s.ownerName, let b = deal.ownerName,
               GreekText.normalize(a) == GreekText.normalize(b) { score += 10; signals.append(.owner) }
            guard signals.count > 1 else { return nil }          // μόνο ο τύπος δεν αρκεί
            return MatchCandidate(dealID: deal.id, score: score, signals: signals)
        }
        .sorted { $0.score != $1.score ? $0.score > $1.score : $0.dealID < $1.dealID }
    }
}

// MARK: - Εφαρμογή δηλώσεων σε συναλλαγή

public enum ClaimOutcome: Equatable, Sendable {
    case applied
    case matchedExisting
    case conflictPending(existing: DealSide)
    case conflictKeptExisting
    case conflictReplaced
}

public enum ConflictResolution: Sendable { case keepExisting, replace }

public struct ClaimApplication: Sendable {
    public let deal: Deal
    public let outcomes: [SideRole: ClaimOutcome]
    public var unresolved: [SideRole] {
        outcomes.filter { if case .conflictPending = $0.value { true } else { false } }.map(\.key).sorted { $0.rawValue < $1.rawValue }
    }
}

public enum ClaimApplier {
    /// Εφαρμόζει τις δηλώσεις ενός πινακίου σε ΥΠΑΡΧΟΥΣΑ συναλλαγή (ή σε νέα, μετά από επιλογή χρήστη).
    /// - Πλευρές που δεν αναφέρονται: ανέγγιχτες (BR-VB-05).
    /// - Ίδια τιμή: matchedExisting, καμία αλλαγή ⇒ καμία διπλή παραγωγή (BR-VB-04).
    /// - Διαφορετική τιμή: conflictPending μέχρι να δοθεί resolution.
    /// Το αποτέλεσμα ΔΕΝ αποθηκεύεται αν `unresolved` δεν είναι κενό (`commitReady()`).
    public static func apply(_ claims: [SideClaim], to deal: Deal, rates: [AgentRate],
                             resolutions: [SideRole: ConflictResolution] = [:]) throws(DomainError) -> ClaimApplication {
        var updated = deal
        var outcomes: [SideRole: ClaimOutcome] = [:]
        for claim in claims {
            guard claim.role.dealType == deal.type, let existing = deal.side(claim.role) else {
                throw .sideNotCompatibleWithDealType
            }
            let proposed = try makeSide(from: claim, deal: deal, rates: rates, keeping: existing)
            let existingKnown = existing.representation != .unknown || existing.fee != .unknown
            if !existingKnown {
                try updated.setSide(proposed); outcomes[claim.role] = .applied
            } else if sameFacts(existing, proposed) {
                outcomes[claim.role] = .matchedExisting
            } else if isPureCompletion(existing: existing, proposed: proposed) {
                try updated.setSide(proposed); outcomes[claim.role] = .applied
            } else {
                switch resolutions[claim.role] {
                case .none: outcomes[claim.role] = .conflictPending(existing: existing)
                case .keepExisting?: outcomes[claim.role] = .conflictKeptExisting
                case .replace?: try updated.setSide(proposed); outcomes[claim.role] = .conflictReplaced
                }
            }
        }
        return ClaimApplication(deal: updated, outcomes: outcomes)
    }

    public static func commitReady(_ a: ClaimApplication) throws(DomainError) -> Deal {
        guard a.unresolved.isEmpty else { throw .unresolvedSubmissionConflicts(a.unresolved) }
        return a.deal
    }

    static func makeSide(from c: SideClaim, deal: Deal, rates: [AgentRate], keeping existing: DealSide) throws(DomainError) -> DealSide {
        var side = existing
        if let agent = c.agentID { side.representation = .agent(id: agent) }
        if let fee = c.fee {
            guard fee.isPositive else { throw .feeMustBePositive }
            guard let agent = side.representation.agentID else { throw .offsetRequiresAgreedFee }
            let rate = try RateResolver.rate(agentID: agent, dealType: deal.type, closingDate: deal.closingDate, history: rates)
            side.fee = .agreed(fee)
            side.agentRate = rate.agentShare             // snapshot (BR-RT-03)
        }
        return side
    }

    static func sameFacts(_ a: DealSide, _ b: DealSide) -> Bool {
        a.representation == b.representation && a.fee == b.fee
    }

    /// Η υπάρχουσα πλευρά είχε μόνο agent χωρίς αμοιβή και το πινακάκι προσθέτει αμοιβή για τον ίδιο agent.
    static func isPureCompletion(existing: DealSide, proposed: DealSide) -> Bool {
        existing.fee == .unknown && existing.representation == proposed.representation
    }
}

// MARK: - Κανονικοποίηση ελληνικού κειμένου

public enum GreekText {
    /// Κεφαλαία, χωρίς τόνους/διαλυτικά, μόνο γράμματα/ψηφία με μονό κενό.
    /// Ίδιος κανόνας με τις στήλες `*_norm` της βάσης (DATABASE_BLUEPRINT §2).
    public static func normalize(_ text: String) -> String {
        var scalars = String.UnicodeScalarView()
        for s in text.uppercased().unicodeScalars {
            if (0x0300...0x036F).contains(s.value) { continue }               // συνδυαστικά σημάδια
            scalars.append(accentMap[s.value].flatMap(Unicode.Scalar.init) ?? s)
        }
        var out = ""
        var pendingSpace = false
        for ch in String(scalars) {
            if ch.isLetter || ch.isNumber {
                if pendingSpace && !out.isEmpty { out.append(" ") }
                out.append(ch); pendingSpace = false
            } else {
                pendingSpace = true
            }
        }
        return out
    }

    private static let accentMap: [UInt32: UInt32] = [
        0x0386: 0x0391, 0x0388: 0x0395, 0x0389: 0x0397, 0x038A: 0x0399,
        0x038C: 0x039F, 0x038E: 0x03A5, 0x038F: 0x03A9, 0x03AA: 0x0399, 0x03AB: 0x03A5,
    ]

    /// Συντελεστής Dice σε δίγραμμα χαρακτήρων των κανονικοποιημένων κειμένων, ως ακέραιο ποσοστό 0…100.
    /// (Ακέραια αριθμητική: το DomainCore δεν χρησιμοποιεί Double — TEST_PLAN T-SEC-09.)
    public static func similarityPercent(_ a: String, _ b: String) -> Int {
        let x = bigrams(normalize(a)), y = bigrams(normalize(b))
        guard !x.isEmpty || !y.isEmpty else { return 100 }
        var counts: [String: Int] = [:]
        for g in x { counts[g, default: 0] += 1 }
        var common = 0
        for g in y where (counts[g] ?? 0) > 0 { common += 1; counts[g]! -= 1 }
        return (200 * common) / (x.count + y.count)
    }

    private static func bigrams(_ s: String) -> [String] {
        let c = Array(s)
        guard c.count >= 2 else { return c.isEmpty ? [] : [String(c)] }
        return (0..<(c.count - 1)).map { String(c[$0...$0 + 1]) }
    }
}
