// DomainCore — Παραγωγή ανά agent για μήνα (BUSINESS_RULES §11, BR-FE-04, BR-TH-06/08/09)
// Πηγή: ΜΟΝΟ οι πλευρές των συναλλαγών (ποτέ τα πινακάκια) ⇒ καμία διπλή καταμέτρηση.

import MoneyKit

public struct AgentProductionRow: Equatable, Sendable {
    public let agentID: String
    public let agentName: String
    public var saleProduction = Money.zero
    public var rentalProduction = Money.zero
    public var agentGross = Money.zero
    public var collaborations = Money.zero
    public var agentNet = Money.zero
    public var officeShare = Money.zero
    public var sides = 0
    public var production: Money { saleProduction + rentalProduction }
}

public struct MonthlyProduction: Equatable, Sendable {
    public let month: YearMonth
    /// Όλοι οι ενεργοί agents (και με μηδενική παραγωγή), φθίνουσα παραγωγή, ισοβαθμία αλφαβητικά.
    public let rows: [AgentProductionRow]
    public let totalProduction: Money
    public let totalOfficeShare: Money
    /// Συναλλαγές του μήνα που είναι draft ή έχουν πλευρά με άγνωστη αμοιβή/εκπροσώπηση.
    public let incompleteDealIDs: [String]

    public static func build(month: YearMonth, agents: [Agent], deals: [Deal]) throws(DomainError) -> MonthlyProduction {
        var rows: [String: AgentProductionRow] = [:]
        for a in agents where a.isActive(in: month) {
            rows[a.id] = AgentProductionRow(agentID: a.id, agentName: a.displayName)
        }
        var incomplete: [String] = []
        var total = Money.zero, office = Money.zero

        for deal in deals where month.contains(deal.closingDate) && deal.status != .cancelled {
            let sides = deal.sides.values.sorted { $0.role.rawValue < $1.role.rawValue }
            if deal.status == .draft || sides.contains(where: { $0.fee == .unknown || $0.representation == .unknown }) {
                incomplete.append(deal.id)
            }
            guard deal.status.countsForProduction else { continue }
            for side in sides {
                guard let split = try side.split(), let agentID = side.representation.agentID else { continue }
                var row = rows[agentID] ?? AgentProductionRow(
                    agentID: agentID, agentName: agents.first { $0.id == agentID }?.displayName ?? agentID)
                switch deal.type {
                case .sale: row.saleProduction += split.fee
                case .rental: row.rentalProduction += split.fee
                }
                row.agentGross += split.agentGross
                row.collaborations += split.collaborations
                row.agentNet += split.agentNet
                row.officeShare += split.office
                row.sides += 1
                rows[agentID] = row
                total += split.fee
                office += split.office
            }
        }
        let sorted = rows.values.sorted {
            $0.production != $1.production ? $0.production > $1.production : $0.agentName < $1.agentName
        }
        return MonthlyProduction(month: month, rows: sorted, totalProduction: total,
                                 totalOfficeShare: office, incompleteDealIDs: incomplete.sorted())
    }
}
