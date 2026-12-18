// DomainCore — Συναλλαγές, πλευρές, ποσοστά (BR-TH-*, BR-RT-*)

import MoneyKit

public enum DealType: String, Sendable, Codable, CaseIterable {
    case sale, rental
    public var sides: (SideRole, SideRole) {
        switch self {
        case .sale: (.buyer, .seller)
        case .rental: (.tenant, .landlord)
        }
    }
}

public enum SideRole: String, Sendable, Codable, CaseIterable {
    case buyer, seller, tenant, landlord
    public var dealType: DealType { self == .buyer || self == .seller ? .sale : .rental }
    /// Η πλευρά που καταθέτει προκαταβολή (BR-DP-05).
    public var isDepositor: Bool { self == .buyer || self == .tenant }
    public var greekName: String {
        switch self {
        case .buyer: "Αγοραστής"
        case .seller: "Πωλητής"
        case .tenant: "Μισθωτής"
        case .landlord: "Εκμισθωτής"
        }
    }
}

public enum DealStatus: String, Sendable, Codable {
    case draft, active, finalized, cancelled

    /// BR-TH-07: επιτρεπτές μεταβάσεις. Η finalized → active απαιτεί elevated επιβεβαίωση (στο Command).
    public func canTransition(to next: DealStatus) -> Bool {
        switch (self, next) {
        case (.draft, .active), (.active, .finalized), (.draft, .cancelled), (.active, .cancelled),
             (.finalized, .active): true
        default: false
        }
    }

    /// BR-TH-08/09: μετρά στην παραγωγή.
    public var countsForProduction: Bool { self == .active || self == .finalized }
}

/// BR-TH-03: η άγνωστη αμοιβή ΔΕΝ είναι μηδέν.
public enum SideFee: Equatable, Sendable, Codable {
    case unknown
    case none
    case agreed(Money)

    public var agreedAmount: Money? { if case .agreed(let m) = self { m } else { nil } }
}

public enum Representation: Equatable, Sendable, Codable {
    case unknown
    case none
    case agent(id: String)
    case external(office: String)

    public var agentID: String? { if case .agent(let id) = self { id } else { nil } }
}

public struct DealSide: Equatable, Sendable, Codable {
    public let role: SideRole
    public var representation: Representation
    public var fee: SideFee
    /// Snapshot ποσοστού agent τη στιγμή που η αμοιβή έγινε `agreed` (BR-RT-03).
    public var agentRate: BasisPoints?
    /// Σύνολο ενεργών συμφωνημένων συνεργασιών της πλευράς (BR-CO-02).
    public var collaborations: Money

    public init(role: SideRole, representation: Representation = .unknown, fee: SideFee = .unknown,
                agentRate: BasisPoints? = nil, collaborations: Money = .zero) {
        self.role = role; self.representation = representation; self.fee = fee
        self.agentRate = agentRate; self.collaborations = collaborations
    }

    /// Οικονομικά της πλευράς, μόνο αν υπάρχει συμφωνημένη αμοιβή και snapshot ποσοστού.
    public func split() throws(DomainError) -> SideSplit? {
        guard case .agreed(let fee) = fee, let rate = agentRate else { return nil }
        return try CommissionCalculator.split(fee: fee, rate: rate, collaborations: collaborations)
    }
}

public struct Deal: Equatable, Sendable, Codable {
    public let id: String
    public var type: DealType
    public var status: DealStatus
    public var closingDate: LocalDate          // μήνας παραγωγής (BR-TH-06)
    public var contractDate: LocalDate?        // μήνας οριστικοποίησης
    public var propertyCode: String?
    public var address: String?
    public var buyerOrTenantName: String?
    public var ownerName: String?
    public private(set) var sides: [SideRole: DealSide]

    /// BR-TH-02 / D-012: κάθε συναλλαγή δημιουργείται με ΚΑΙ τις δύο πλευρές, αρχικά άγνωστες.
    public init(id: String, type: DealType, status: DealStatus = .draft, closingDate: LocalDate,
                contractDate: LocalDate? = nil, propertyCode: String? = nil, address: String? = nil,
                buyerOrTenantName: String? = nil, ownerName: String? = nil) {
        self.id = id; self.type = type; self.status = status; self.closingDate = closingDate
        self.contractDate = contractDate; self.propertyCode = propertyCode; self.address = address
        self.buyerOrTenantName = buyerOrTenantName; self.ownerName = ownerName
        let (a, b) = type.sides
        self.sides = [a: DealSide(role: a), b: DealSide(role: b)]
    }

    public func side(_ role: SideRole) -> DealSide? { sides[role] }

    public mutating func setSide(_ side: DealSide) throws(DomainError) {
        guard side.role.dealType == type else { throw .sideNotCompatibleWithDealType }
        sides[side.role] = side
    }

    public mutating func transition(to next: DealStatus) throws(DomainError) {
        guard status.canTransition(to: next) else { throw .invalidStatusTransition(from: status, to: next) }
        status = next
    }
}

/// Εγγραφή ιστορικού ποσοστού (append-only, BR-RT-01/05).
public struct AgentRate: Equatable, Sendable, Codable {
    public let id: String
    public let agentID: String
    public let dealType: DealType
    public let agentShare: BasisPoints
    public let effectiveFrom: LocalDate
    public init(id: String, agentID: String, dealType: DealType, agentShare: BasisPoints, effectiveFrom: LocalDate) {
        self.id = id; self.agentID = agentID; self.dealType = dealType
        self.agentShare = agentShare; self.effectiveFrom = effectiveFrom
    }
}

public enum RateResolver {
    /// BR-RT-02 (εγκρίθηκε Q-02): ισχύει το ποσοστό με το μεγαλύτερο effective_from ≤ ημερομηνία ΚΛΕΙΣΙΜΑΤΟΣ.
    public static func rate(agentID: String, dealType: DealType, closingDate: LocalDate,
                            history: [AgentRate]) throws(DomainError) -> AgentRate {
        let candidates = history.filter {
            $0.agentID == agentID && $0.dealType == dealType && $0.effectiveFrom <= closingDate
        }
        guard let best = candidates.max(by: { $0.effectiveFrom < $1.effectiveFrom }) else {
            throw .noRateForDate(agentID: agentID, date: closingDate)
        }
        return best
    }
}

public struct Agent: Equatable, Sendable, Codable {
    public let id: String
    public var displayName: String
    public var isOwner: Bool
    public var activeFrom: LocalDate
    public var activeTo: LocalDate?
    public init(id: String, displayName: String, isOwner: Bool = false, activeFrom: LocalDate, activeTo: LocalDate? = nil) {
        self.id = id; self.displayName = displayName; self.isOwner = isOwner
        self.activeFrom = activeFrom; self.activeTo = activeTo
    }

    /// BR §11: ενεργός στον μήνα αν active_from ≤ τέλος μήνα και (active_to κενό ή ≥ αρχή μήνα).
    public func isActive(in month: YearMonth) -> Bool {
        activeFrom <= month.lastDay && (activeTo.map { $0 >= month.firstDay } ?? true)
    }
}

public enum AgentPayoutPolicy {
    /// BR-CN-06 (εγκρίθηκε Q-04): ο owner-agent δεν παίρνει payout· μόνο εσωτερική μεταφορά.
    public static func validatePayout(to agent: Agent, amount: Money) throws(DomainError) {
        guard amount.isPositive else { throw .invalidAmount }
        guard !agent.isOwner else { throw .agentPayoutToOwnerNotAllowed }
    }
}
