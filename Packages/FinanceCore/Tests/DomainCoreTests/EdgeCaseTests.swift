import Testing
import MoneyKit
@testable import DomainCore

@Suite("Edge cases (TEST_PLAN §3) και ιδιότητες (§5)")
struct EdgeCaseTests {

    @Test("T-BL-01 / T-BL-28 — ποσοστό με ημερομηνία κλεισίματος (Q-02)")
    func rateByClosingDate() throws {
        let history = [
            AgentRate(id: "r1", agentID: "A", dealType: .sale, agentShare: bp(6_000), effectiveFrom: date("2025-01-01")),
            AgentRate(id: "r2", agentID: "A", dealType: .sale, agentShare: bp(7_000), effectiveFrom: date("2026-12-15")),
        ]
        // κλείσιμο 10/12 (συμβόλαιο 20/12) ⇒ 60%
        #expect(try RateResolver.rate(agentID: "A", dealType: .sale, closingDate: date("2026-12-10"), history: history).agentShare == bp(6_000))
        #expect(try RateResolver.rate(agentID: "A", dealType: .sale, closingDate: date("2026-12-15"), history: history).agentShare == bp(7_000))
    }

    @Test("T-BL-02 — νέο ποσοστό δεν αλλάζει πλευρά με snapshot")
    func snapshotIsStable() throws {
        let deal = Fx.sale(buyer: ("A", 4_000), seller: nil)                      // snapshot 60%
        _ = AgentRate(id: "r9", agentID: "A", dealType: .sale, agentShare: bp(7_000), effectiveFrom: date("2026-01-01"))
        #expect(try deal.side(.buyer)?.split()?.agentGross == eur(2_400))
    }

    @Test("T-BL-03 — χωρίς ποσοστό για την ημερομηνία ⇒ σφάλμα")
    func noRate() {
        #expect(throws: DomainError.noRateForDate(agentID: "Z", date: date("2026-12-10"))) {
            try RateResolver.rate(agentID: "Z", dealType: .sale, closingDate: date("2026-12-10"), history: Fx.rates60())
        }
    }

    @Test("T-BL-04 — άγνωστη πλευρά δεν είναι 0· συναλλαγή στις ελλιπείς")
    func unknownSide() throws {
        let deal = Fx.sale(buyer: ("A", 4_000), seller: nil)
        #expect(deal.side(.seller)?.fee == .unknown)
        #expect(try deal.side(.seller)?.split() == nil)
        let r = try MonthlyProduction.build(month: Fx.dec2026, agents: [Fx.agentA], deals: [deal])
        #expect(r.incompleteDealIDs == ["D1"])
    }

    @Test("T-BL-05 / BR-TH-09 — ακυρωμένη και πρόχειρη δεν μετρούν στην παραγωγή")
    func cancelledAndDraft() throws {
        let cancelled = Fx.sale(id: "C1", buyer: ("A", 4_000), seller: ("A", 4_000), status: .cancelled)
        let draft = Fx.sale(id: "D9", buyer: ("A", 1_000), seller: nil, status: .draft)
        let r = try MonthlyProduction.build(month: Fx.dec2026, agents: [Fx.agentA], deals: [cancelled, draft])
        #expect(r.totalProduction == .zero)
        #expect(r.incompleteDealIDs == ["D9"])
    }

    @Test("T-BL-07 — 0,05 € × 50%: agent 0,03, γραφείο 0,02")
    func tinyRounding() throws {
        let s = try CommissionCalculator.split(fee: .cents(5), rate: bp(5_000))
        #expect(s.agentGross == .cents(3) && s.office == .cents(2))
    }

    @Test("T-BL-09 — ποσοστά 0% και 100%")
    func extremeRates() throws {
        let zero = try CommissionCalculator.split(fee: eur(4_000), rate: bp(0))
        #expect(zero.agentGross == .zero && zero.office == eur(4_000))
        let full = try CommissionCalculator.split(fee: eur(4_000), rate: bp(10_000))
        #expect(full.agentGross == eur(4_000) && full.office == .zero)
    }

    @Test("T-BL-10 — συνεργασία ίση με το μερίδιο ⇒ agentNet 0")
    func collabEqualShare() throws {
        let s = try CommissionCalculator.split(fee: eur(4_000), rate: bp(6_000), collaborations: eur(2_400))
        #expect(s.agentNet == .zero && s.office == eur(1_600))
    }

    @Test("T-BL-11/12 — όρια μήνα παραγωγής")
    func monthBoundaries() throws {
        let dec = Fx.sale(id: "X1", closing: "2026-12-31", buyer: ("A", 1_000), seller: nil)
        let jan = Fx.sale(id: "X2", closing: "2027-01-01", buyer: ("A", 2_000), seller: nil)
        let r = try MonthlyProduction.build(month: Fx.dec2026, agents: [Fx.agentA], deals: [dec, jan])
        #expect(r.totalProduction == eur(1_000))
    }

    @Test("T-BL-14/15 — ενεργοί agents με 0, φθίνουσα σειρά, ισοβαθμία αλφαβητικά, ανενεργός εκτός")
    func reportOrdering() throws {
        let left = Agent(id: "L", displayName: "Λάμπρος", activeFrom: date("2025-01-01"), activeTo: date("2026-11-30"))
        let deals = [Fx.sale(id: "1", buyer: ("B", 3_000), seller: ("A", 3_000)),
                     Fx.sale(id: "2", buyer: ("A", 500), seller: nil)]
        let r = try MonthlyProduction.build(month: Fx.dec2026, agents: [Fx.agentC, Fx.agentB, Fx.agentA, left], deals: deals)
        #expect(r.rows.map(\.agentID) == ["A", "B", "C"])     // 3.500, 3.000, 0 — ο L δεν εμφανίζεται
        #expect(r.rows.last?.production == .zero)

        let tie = try MonthlyProduction.build(month: Fx.dec2026, agents: [Fx.agentB, Fx.agentA], deals: [])
        #expect(tie.rows.map(\.agentName) == ["Αλέξανδρος", "Βασιλική"])
    }

    @Test("T-BL-16 — υπερείσπραξη: ειδοποίηση, καταχώρηση μόνο με επιβεβαίωση (Q-05)")
    func overcollection() throws {
        #expect(throws: DomainError.overcollectionNotAcknowledged(excess: eur(200))) {
            try FeeCollection.validate(fee: eur(4_000), alreadyReceived: eur(4_000), newReceipt: eur(200),
                                       overcollectionAcknowledged: false)
        }
        let ok = try FeeCollection.validate(fee: eur(4_000), alreadyReceived: eur(4_000), newReceipt: eur(200),
                                            overcollectionAcknowledged: true)
        #expect(ok == .overcollection(excess: eur(200)))
        #expect(FeeCollection.outstanding(fee: eur(4_000), received: eur(4_200)) == -eur(200))
        #expect(try FeeCollection.assess(fee: eur(4_000), alreadyReceived: eur(1_000), newReceipt: eur(500))
                == .withinFee(remainingAfter: eur(2_500)))
    }

    @Test("T-BL-17 — αντιλογισμός συμψηφισμού επαναφέρει το διαθέσιμο· αντιλογισμός παραλαβής δεν γίνεται αρνητικός")
    func depositReversals() throws {
        var l = DepositLedger(depositorSide: .buyer)
        try l.apply(.init(id: "r", kind: .receipt, amount: eur(5_000), date: date("2026-12-10")), dealStatus: .active, outstandingFeeOfDepositor: eur(4_000))
        try l.apply(.init(id: "o", kind: .offsetToFee, amount: eur(4_000), date: date("2026-12-11"), targetSide: .buyer), dealStatus: .active, outstandingFeeOfDepositor: eur(4_000))
        #expect(throws: DomainError.reversalWouldMakeBalanceNegative) {   // F-01
            try l.validate(.init(id: "rr", kind: .receipt, amount: eur(5_000), date: date("2026-12-12"), reversesID: "r"),
                           dealStatus: .active, outstandingFeeOfDepositor: .zero)
        }
        #expect(throws: DomainError.reversalMismatch) {
            try l.validate(.init(id: "or", kind: .offsetToFee, amount: eur(100), date: date("2026-12-12"), targetSide: .buyer, reversesID: "o"),
                           dealStatus: .active, outstandingFeeOfDepositor: .zero)
        }
        try l.apply(.init(id: "or", kind: .offsetToFee, amount: eur(4_000), date: date("2026-12-12"), targetSide: .buyer, reversesID: "o"),
                    dealStatus: .active, outstandingFeeOfDepositor: .zero)
        #expect(l.available == eur(5_000))
        #expect(throws: DomainError.alreadyReversed) {
            try l.validate(.init(id: "or2", kind: .offsetToFee, amount: eur(4_000), date: date("2026-12-12"), targetSide: .buyer, reversesID: "o"),
                           dealStatus: .active, outstandingFeeOfDepositor: .zero)
        }
    }

    @Test("Ακύρωση: επιστροφή λόγω ακύρωσης επιτρέπεται μόνο σε ακυρωμένη συναλλαγή")
    func refundOnCancellation() throws {
        var l = DepositLedger(depositorSide: .tenant)
        try l.apply(.init(id: "r", kind: .receipt, amount: eur(800), date: date("2026-12-10")), dealStatus: .active, outstandingFeeOfDepositor: nil)
        try l.apply(.init(id: "c", kind: .refundCancellation, amount: eur(800), date: date("2026-12-12")), dealStatus: .cancelled, outstandingFeeOfDepositor: nil)
        #expect(l.available == .zero)
    }

    @Test("T-BL-25 / BR-TH-07 — μεταβάσεις κατάστασης")
    func statusTransitions() throws {
        var d = Deal(id: "S", type: .sale, closingDate: date("2026-12-01"))
        try d.transition(to: .active)
        try d.transition(to: .finalized)
        try d.transition(to: .active)                            // επαναφορά (elevated στο Command)
        try d.transition(to: .cancelled)
        #expect(throws: DomainError.invalidStatusTransition(from: .cancelled, to: .active)) { try d.transition(to: .active) }
        var e = Deal(id: "E", type: .sale, closingDate: date("2026-12-01"))
        #expect(throws: DomainError.invalidStatusTransition(from: .draft, to: .finalized)) { try e.transition(to: .finalized) }
    }

    @Test("BR-TH-02 — πλευρές μίσθωσης δεν μπαίνουν σε πώληση")
    func sideCompatibility() {
        var d = Deal(id: "S", type: .sale, closingDate: date("2026-12-01"))
        #expect(throws: DomainError.sideNotCompatibleWithDealType) { try d.setSide(DealSide(role: .tenant)) }
        #expect(d.sides.keys.sorted { $0.rawValue < $1.rawValue } == [.buyer, .seller])
    }

    @Test("T-BL-27 — owner-agent: μερίδιο υπολογίζεται, payout απορρίπτεται (Q-04)")
    func ownerAgent() throws {
        let deal = Fx.sale(buyer: ("O", 4_000), seller: nil)
        let row = try #require(try MonthlyProduction.build(month: Fx.dec2026, agents: [Fx.owner], deals: [deal]).rows.first)
        #expect(row.agentGross == eur(2_400))
        #expect(throws: DomainError.agentPayoutToOwnerNotAllowed) { try AgentPayoutPolicy.validatePayout(to: Fx.owner, amount: eur(2_400)) }
        try AgentPayoutPolicy.validatePayout(to: Fx.agentA, amount: eur(2_400))
    }

    @Test("T-BL-29 — EXTRA με άλλη καθαρή αξία: ανεξάρτητο, χωρίς ειδοποίηση, παραγωγή επί της αμοιβής (Q-01)")
    func extraIndependent() throws {
        let extra = try VAT.fromNet(eur(3_900))                       // αποθηκεύεται όπως δόθηκε
        #expect(extra.net == eur(3_900) && extra.vat == eur(936) && extra.total == eur(4_836))
        let deal = Fx.sale(buyer: ("A", 4_000), seller: nil)
        let row = try #require(try MonthlyProduction.build(month: Fx.dec2026, agents: [Fx.agentA], deals: [deal]).rows.first)
        #expect(row.production == eur(4_000) && row.agentGross == eur(2_400))
    }

    @Test("Personal Finance — ακύρωση μόνο χωρίς πληρωμές· όχι πληρωμή σε ακυρωμένο")
    func planCancel() throws {
        var p = PlanItem(id: "p", domain: .personal, kind: .expense, amount: eur(100), dueDate: date("2026-12-01"))
        #expect(p.status(today: date("2026-12-18")) == .overdue)
        try p.pay(.init(id: "m", amount: eur(10), date: date("2026-12-02")))
        #expect(throws: DomainError.cannotCancelPartiallySettledPlan) { try p.cancel() }
        var q = PlanItem(id: "q", domain: .personal, kind: .expense, amount: eur(100), dueDate: date("2026-12-31"))
        try q.cancel()
        #expect(throws: DomainError.planItemCancelled) { try q.pay(.init(id: "m", amount: eur(10), date: date("2026-12-02"))) }
    }

    @Test("Ελληνική κανονικοποίηση και ημερομηνίες")
    func greekAndDates() throws {
        #expect(GreekText.normalize("  Καύσιμα ") == "ΚΑΥΣΙΜΑ")
        #expect(GreekText.normalize("ΚΑΎΣΙΜΑ") == GreekText.normalize("καυσιμα"))
        #expect(GreekText.normalize("Τσιμισκή 45, Θεσ/νίκη") == "ΤΣΙΜΙΣΚΗ 45 ΘΕΣ ΝΙΚΗ")
        #expect(GreekText.normalize("προϊόν") == "ΠΡΟΙΟΝ")
        #expect(throws: DomainError.invalidDate("2026-2-30")) { try LocalDate(2026, 2, 30) }
        #expect(try LocalDate(2028, 2, 29).iso == "2028-02-29")
        #expect(date("2026-12-31").days(to: date("2027-01-07")) == 7)
        #expect(date("1970-01-01").dayNumber == 0)
    }

    // MARK: Ιδιότητες (seeded, ντετερμινιστικές)

    @Test("Ιδιότητα 1–2 — agentGross + office == fee και 0 ≤ agentGross ≤ fee (20.000 περιπτώσεις)")
    func partsSumToWhole() throws {
        var rng = SplitMix64(seed: 42)
        for _ in 0..<20_000 {
            let fee = Money.cents(Int64(rng.next() % 1_000_000_000_00) + 1)
            let rate = bp(Int(rng.next() % 10_001))
            let s = try CommissionCalculator.split(fee: fee, rate: rate)
            #expect(s.agentGross + s.office == fee)
            #expect(s.agentGross >= .zero && s.agentGross <= fee)
        }
    }

    @Test("Ιδιότητα ΦΠΑ — fromTotal(fromNet(net).total).net == net (20.000 περιπτώσεις)")
    func vatRoundTrip() throws {
        var rng = SplitMix64(seed: 7)
        for _ in 0..<20_000 {
            let net = Money.cents(Int64(rng.next() % 1_000_000_000_00))
            #expect(try VAT.fromTotal(try VAT.fromNet(net).total).net == net)
        }
    }

    @Test("Ιδιότητα 3 — τυχαίες έγκυρες κινήσεις προκαταβολής: υπόλοιπο ποτέ αρνητικό")
    func depositNeverNegative() throws {
        var rng = SplitMix64(seed: 99)
        for round in 0..<300 {
            var l = DepositLedger(depositorSide: .buyer)
            var outstanding = eur(4_000)
            for i in 0..<20 {
                let kinds: [DepositMovementKind] = [.receipt, .offsetToFee, .refundForSeller]
                let kind = kinds[Int(rng.next() % 3)]
                let m = DepositMovement(id: "\(round)-\(i)", kind: kind, amount: .cents(Int64(rng.next() % 300_000) + 1),
                                        date: date("2026-12-10"), targetSide: kind == .offsetToFee ? .buyer : nil)
                do {
                    try l.apply(m, dealStatus: .active, outstandingFeeOfDepositor: outstanding)
                    if kind == .offsetToFee { outstanding -= m.amount }
                } catch {
                    // απορρίψεις αναμενόμενες
                }
                #expect(!l.available.isNegative)
                #expect(!outstanding.isNegative)
            }
        }
    }
}

/// Μικρή ντετερμινιστική γεννήτρια (ίδια αποτελέσματα σε κάθε πλατφόρμα).
struct SplitMix64 {
    var state: UInt64
    init(seed: UInt64) { state = seed }
    mutating func next() -> UInt64 {
        state &+= 0x9E37_79B9_7F4A_7C15
        var z = state
        z = (z ^ (z >> 30)) &* 0xBF58_476D_1CE4_E5B9
        z = (z ^ (z >> 27)) &* 0x94D0_49BB_1331_11EB
        return z ^ (z >> 31)
    }
}
