import MoneyKit
@testable import DomainCore

/// Βοηθητικά για tests. Ποσά σε ευρώ για αναγνωσιμότητα: `eur(4_000)` = 4.000,00 €.
func eur(_ euros: Int64) -> Money { .euros(euros) }
func bp(_ v: Int) -> BasisPoints { try! BasisPoints(v) }
func date(_ iso: String) -> LocalDate { try! LocalDate(iso: iso) }

enum Fx {
    static let dec2026 = YearMonth(year: 2026, month: 12)
    static let agentA = Agent(id: "A", displayName: "Αλέξανδρος", activeFrom: date("2025-01-01"))
    static let agentB = Agent(id: "B", displayName: "Βασιλική", activeFrom: date("2025-01-01"))
    static let agentC = Agent(id: "C", displayName: "Γιώργος", activeFrom: date("2025-01-01"))
    static let owner  = Agent(id: "O", displayName: "Ιδιοκτήτης", isOwner: true, activeFrom: date("2025-01-01"))

    static func rates60(_ agents: [String] = ["A", "B", "C", "O"]) -> [AgentRate] {
        agents.flatMap { a in DealType.allCases.map {
            AgentRate(id: "r-\(a)-\($0)", agentID: a, dealType: $0, agentShare: bp(6_000), effectiveFrom: date("2025-01-01"))
        } }
    }

    /// Ενεργή πώληση με τις δύο πλευρές agreed.
    static func sale(id: String = "D1", closing: String = "2026-12-10",
                     buyer: (agent: String, fee: Int64)?, seller: (agent: String, fee: Int64)?,
                     rate: Int = 6_000, status: DealStatus = .active) -> Deal {
        var d = Deal(id: id, type: .sale, status: status, closingDate: date(closing), propertyCode: "12345")
        if let b = buyer {
            try! d.setSide(DealSide(role: .buyer, representation: .agent(id: b.agent), fee: .agreed(eur(b.fee)), agentRate: bp(rate)))
        }
        if let s = seller {
            try! d.setSide(DealSide(role: .seller, representation: .agent(id: s.agent), fee: .agreed(eur(s.fee)), agentRate: bp(rate)))
        }
        return d
    }
}
