import Testing
import MoneyKit
@testable import DomainCore

/// Υποχρεωτικά σενάρια Α–Ζ (TEST_PLAN §2). Οι αναμενόμενες τιμές είναι υπολογισμένες με το χέρι.
@Suite("Υποχρεωτικά σενάρια Α–Ζ")
struct MandatoryScenariosTests {

    // MARK: Σενάριο Α
    @Test("Σενάριο Α — ένας agent, δύο πλευρές, 60%")
    func scenarioA() throws {
        let deal = Fx.sale(buyer: ("A", 4_000), seller: ("A", 4_000))
        let report = try MonthlyProduction.build(month: Fx.dec2026, agents: [Fx.agentA], deals: [deal])
        let row = try #require(report.rows.first { $0.agentID == "A" })
        #expect(row.production == eur(8_000))                 // 4.000 + 4.000
        #expect(row.agentGross == eur(4_800))                 // 60% × 8.000
        #expect(row.officeShare == eur(3_200))                // 8.000 − 4.800
        #expect(row.sides == 2)
        #expect(GreekFormat.share(bp(6_000), row.agentGross) == "60% · 4.800,00 €")
        #expect(GreekFormat.share(bp(6_000).complement, row.officeShare) == "40% · 3.200,00 €")
        #expect(report.rows.filter { $0.agentID == "A" }.count == 1)
    }

    // MARK: Σενάριο Β
    @Test("Σενάριο Β — δύο agents, ο καθένας μόνο τη δική του πλευρά")
    func scenarioB() throws {
        let deal = Fx.sale(buyer: ("A", 4_000), seller: ("B", 4_000))
        let r = try MonthlyProduction.build(month: Fx.dec2026, agents: [Fx.agentA, Fx.agentB], deals: [deal])
        let a = try #require(r.rows.first { $0.agentID == "A" })
        let b = try #require(r.rows.first { $0.agentID == "B" })
        #expect(a.production == eur(4_000) && a.agentGross == eur(2_400) && a.officeShare == eur(1_600))
        #expect(b.production == eur(4_000) && b.agentGross == eur(2_400) && b.officeShare == eur(1_600))
        #expect(r.totalOfficeShare == eur(3_200))
        #expect(r.totalProduction == eur(8_000))              // = Σ fees, καμία διπλή
    }

    // MARK: Σενάριο Γ
    @Test("Σενάριο Γ — συνεργασία μειώνει μόνο το μερίδιο agent")
    func scenarioC() throws {
        var deal = Fx.sale(buyer: ("A", 4_000), seller: ("A", 4_000))
        var seller = try #require(deal.side(.seller))
        try CommissionCalculator.validateNewCollaboration(eur(1_000), on: seller)
        seller.collaborations = eur(1_000)
        try deal.setSide(seller)

        let row = try #require(try MonthlyProduction.build(month: Fx.dec2026, agents: [Fx.agentA], deals: [deal]).rows.first)
        #expect(row.agentGross == eur(4_800))
        #expect(row.collaborations == eur(1_000))
        #expect(row.agentNet == eur(3_800))
        #expect(row.officeShare == eur(3_200))                // αμετάβλητο
        #expect(row.production == eur(8_000))                 // αμετάβλητη
    }

    @Test("Σενάριο Γ (αρνητικό) — συνεργασία > μεριδίου πλευράς απορρίπτεται")
    func scenarioCOverLimit() throws {
        let seller = try #require(Fx.sale(buyer: nil, seller: ("A", 4_000)).side(.seller))   // agentGross 2.400
        #expect(throws: DomainError.collaborationExceedsAgentShare(agentShare: eur(2_400), requested: eur(2_500))) {
            try CommissionCalculator.validateNewCollaboration(eur(2_500), on: seller)
        }
    }

    // MARK: Σενάριο Δ
    @Test("Σενάριο Δ — δύο πινακάκια, μία συναλλαγή, καμία διπλή παραγωγή")
    func scenarioD() throws {
        let rates = Fx.rates60()
        let sub1 = ParsedSubmission(dealType: .sale, propertyCode: "12345", closingDate: date("2026-12-10"),
                                    claims: [SideClaim(role: .buyer, agentID: "A", fee: eur(4_000))])
        // Π1: καμία υποψήφια ⇒ ο χρήστης επιλέγει «Νέα συναλλαγή».
        #expect(SubmissionMatcher.candidates(for: sub1, in: []).isEmpty)
        let fresh = Deal(id: "D1", type: .sale, status: .active, closingDate: date("2026-12-10"), propertyCode: "12345")
        var deal = try ClaimApplier.commitReady(try ClaimApplier.apply(sub1.claims, to: fresh, rates: rates))
        #expect(deal.side(.seller)?.fee == .unknown)          // όχι 0

        // Π2: η συναλλαγή προτείνεται, ο χρήστης επιλέγει «Σύνδεση».
        let sub2 = ParsedSubmission(dealType: .sale, propertyCode: "12345", closingDate: date("2026-12-10"),
                                    claims: [SideClaim(role: .seller, agentID: "B", fee: eur(4_000))])
        let c = SubmissionMatcher.candidates(for: sub2, in: [deal])
        #expect(c.count == 1 && c[0].dealID == "D1" && c[0].score >= 70 && c[0].isSuggested)
        deal = try ClaimApplier.commitReady(try ClaimApplier.apply(sub2.claims, to: deal, rates: rates))

        let r = try MonthlyProduction.build(month: Fx.dec2026, agents: [Fx.agentA, Fx.agentB], deals: [deal])
        #expect(r.rows.first { $0.agentID == "A" }?.production == eur(4_000))
        #expect(r.rows.first { $0.agentID == "B" }?.production == eur(4_000))
        #expect(r.totalProduction == eur(8_000))
    }

    @Test("Σενάριο Δ2 — δεύτερο πινακάκι επαναλαμβάνει την ίδια πλευρά ⇒ matchedExisting")
    func scenarioD2() throws {
        let deal = Fx.sale(buyer: ("A", 4_000), seller: nil)
        let app = try ClaimApplier.apply([SideClaim(role: .buyer, agentID: "A", fee: eur(4_000)),
                                          SideClaim(role: .seller, agentID: "B", fee: eur(4_000))],
                                         to: deal, rates: Fx.rates60())
        #expect(app.outcomes[.buyer] == .matchedExisting)
        #expect(app.outcomes[.seller] == .applied)
        let r = try MonthlyProduction.build(month: Fx.dec2026, agents: [Fx.agentA, Fx.agentB],
                                            deals: [try ClaimApplier.commitReady(app)])
        #expect(r.rows.first { $0.agentID == "A" }?.production == eur(4_000))   // όχι 8.000
    }

    @Test("Σενάριο Δ3 — διαφορετική αμοιβή ⇒ σύγκρουση, τίποτα δεν αποθηκεύεται χωρίς απόφαση")
    func scenarioD3() throws {
        let deal = Fx.sale(buyer: ("A", 4_000), seller: nil)
        let claim = [SideClaim(role: .buyer, agentID: "A", fee: eur(4_500))]
        let app = try ClaimApplier.apply(claim, to: deal, rates: Fx.rates60())
        #expect(app.unresolved == [.buyer])
        #expect(throws: DomainError.unresolvedSubmissionConflicts([.buyer])) { try ClaimApplier.commitReady(app) }

        let kept = try ClaimApplier.apply(claim, to: deal, rates: Fx.rates60(), resolutions: [.buyer: .keepExisting])
        #expect(try ClaimApplier.commitReady(kept).side(.buyer)?.fee == .agreed(eur(4_000)))
        let replaced = try ClaimApplier.apply(claim, to: deal, rates: Fx.rates60(), resolutions: [.buyer: .replace])
        #expect(try ClaimApplier.commitReady(replaced).side(.buyer)?.fee == .agreed(eur(4_500)))
    }

    @Test("Σενάριο Δ5 — ταίριασμα μόνο σε διεύθυνση ⇒ χαμηλή βεβαιότητα, όχι πρόταση")
    func scenarioD5() throws {
        var deal = Fx.sale(buyer: ("A", 4_000), seller: nil)
        deal.propertyCode = "99999"; deal.address = "Τσιμισκή 45, Θεσσαλονίκη"
        let sub = ParsedSubmission(dealType: .sale, propertyCode: "11111", address: "ΤΣΙΜΙΣΚΗ 45 ΘΕΣΣΑΛΟΝΙΚΗ",
                                   closingDate: date("2026-03-01"), claims: [])
        let c = try #require(SubmissionMatcher.candidates(for: sub, in: [deal]).first)
        #expect(c.isLowConfidence)
        #expect(!c.isSuggested)
    }

    // MARK: Σενάριο Ε
    @Test("Σενάριο Ε — προκαταβολή 5.000: συμψηφισμός 4.000, επιστροφή 1.000, υπόλοιπο 0")
    func scenarioE() throws {
        var ledger = DepositLedger(depositorSide: .buyer)
        var buyerReceived = Money.zero
        let buyerFee = eur(4_000)

        try ledger.apply(.init(id: "m1", kind: .receipt, amount: eur(5_000), date: date("2026-12-10")),
                         dealStatus: .active, outstandingFeeOfDepositor: buyerFee - buyerReceived)
        try ledger.apply(.init(id: "m2", kind: .offsetToFee, amount: eur(4_000), date: date("2026-12-20"), targetSide: .buyer),
                         dealStatus: .active, outstandingFeeOfDepositor: buyerFee - buyerReceived)
        buyerReceived += eur(4_000)                                // η αντίστοιχη είσπραξη αμοιβής (ίδιο transaction)
        try ledger.apply(.init(id: "m3", kind: .refundForSeller, amount: eur(1_000), date: date("2026-12-21")),
                         dealStatus: .active, outstandingFeeOfDepositor: buyerFee - buyerReceived)

        #expect(ledger.available == .zero)
        #expect(ledger.canClose)
        #expect(ledger.totals == .init(received: eur(5_000), offset: eur(4_000), refunded: eur(1_000)))
        #expect(FeeCollection.outstanding(fee: buyerFee, received: buyerReceived) == .zero)
        // Η προκαταβολή δεν είναι έσοδο: το μόνο «έσοδο» είναι η είσπραξη αμοιβής 4.000.
        #expect(buyerReceived == eur(4_000))
    }

    @Test("Σενάριο Ε (αρνητικά) — διπλός συμψηφισμός, υπέρβαση, ακύρωση")
    func scenarioENegative() throws {
        var ledger = DepositLedger(depositorSide: .buyer)
        try ledger.apply(.init(id: "m1", kind: .receipt, amount: eur(5_000), date: date("2026-12-10")),
                         dealStatus: .active, outstandingFeeOfDepositor: eur(4_000))
        try ledger.apply(.init(id: "m2", kind: .offsetToFee, amount: eur(4_000), date: date("2026-12-20"), targetSide: .buyer),
                         dealStatus: .active, outstandingFeeOfDepositor: eur(4_000))
        // δεύτερος συμψηφισμός: ανεξόφλητο 0
        #expect(throws: DomainError.offsetExceedsOutstandingFee(outstanding: .zero, requested: eur(1_000))) {
            try ledger.validate(.init(id: "x", kind: .offsetToFee, amount: eur(1_000), date: date("2026-12-21"), targetSide: .buyer),
                                dealStatus: .active, outstandingFeeOfDepositor: .zero)
        }
        // επιστροφή 1.001 > διαθέσιμου 1.000
        #expect(throws: DomainError.depositInsufficientBalance(available: eur(1_000), requested: .cents(100_100))) {
            try ledger.validate(.init(id: "x", kind: .refundForSeller, amount: .cents(100_100), date: date("2026-12-21")),
                                dealStatus: .active, outstandingFeeOfDepositor: .zero)
        }
        // επιστροφή λόγω ακύρωσης σε ενεργή συναλλαγή
        #expect(throws: DomainError.refundOnCancellationRequiresCancelledDeal) {
            try ledger.validate(.init(id: "x", kind: .refundCancellation, amount: eur(100), date: date("2026-12-21")),
                                dealStatus: .active, outstandingFeeOfDepositor: .zero)
        }
        // συμψηφισμός με λάθος πλευρά
        #expect(throws: DomainError.offsetWrongSide) {
            try ledger.validate(.init(id: "x", kind: .offsetToFee, amount: eur(100), date: date("2026-12-21"), targetSide: .seller),
                                dealStatus: .active, outstandingFeeOfDepositor: eur(4_000))
        }
        #expect(!ledger.canClose)
    }

    // MARK: Σενάριο ΣΤ
    @Test("Σενάριο ΣΤ — ΦΠΑ 24%: 1.000 ⇄ 1.240")
    func scenarioF() throws {
        let a = try VAT.fromNet(eur(1_000))
        #expect(a.vat == eur(240) && a.total == eur(1_240))
        let b = try VAT.fromTotal(eur(1_240))
        #expect(b.net == eur(1_000) && b.vat == eur(240))
    }

    struct VatCase: Sendable, CustomTestStringConvertible {
        let input: Int64, fromTotal: Bool, net: Int64, vat: Int64, total: Int64
        var testDescription: String { "\(fromTotal ? "σύνολο" : "καθαρό") \(input)" }
    }

    @Test("Σενάριο ΣΤ — οριακές τιμές ΦΠΑ (λεπτά)", arguments: [
        VatCase(input: 10_000, fromTotal: true, net: 8_065, vat: 1_935, total: 10_000), // 100,00/1,24 = 80,645… → 80,65
        VatCase(input: 1, fromTotal: true, net: 1, vat: 0, total: 1),
        VatCase(input: 124, fromTotal: true, net: 100, vat: 24, total: 124),
        VatCase(input: 2, fromTotal: false, net: 2, vat: 0, total: 2),                   // 0,0048 → 0
        VatCase(input: 3, fromTotal: false, net: 3, vat: 1, total: 4),                   // 0,0072 → 0,01
    ])
    func scenarioFEdges(_ c: VatCase) throws {
        let v = c.fromTotal ? try VAT.fromTotal(.cents(c.input)) : try VAT.fromNet(.cents(c.input))
        #expect(v.net == .cents(c.net) && v.vat == .cents(c.vat) && v.total == .cents(c.total))
        #expect(v.net + v.vat == v.total)
    }

    // MARK: Σενάριο Ζ
    @Test("Σενάριο Ζ — προγραμματισμένο 1.000, πληρωμές 300 + 200 ⇒ υπόλοιπο 500")
    func scenarioG() throws {
        var plan = PlanItem(id: "p1", domain: .personal, kind: .expense, amount: eur(1_000), dueDate: date("2026-12-31"))
        try plan.pay(.init(id: "m1", amount: eur(300), date: date("2026-12-01")))
        try plan.pay(.init(id: "m2", amount: eur(200), date: date("2026-12-05")))
        #expect(plan.remaining == eur(500))
        #expect(plan.status(today: date("2026-12-18")) == .partiallySettled)

        #expect(throws: DomainError.paymentExceedsRemaining(remaining: eur(500), requested: eur(600))) {
            try plan.pay(.init(id: "m3", amount: eur(600), date: date("2026-12-06")))
        }
        try plan.pay(.init(id: "m2r", amount: eur(200), date: date("2026-12-07"), reversesID: "m2"))   // αντιλογισμός
        #expect(plan.remaining == eur(700))
        #expect(throws: DomainError.alreadyReversed) {
            try plan.pay(.init(id: "m2r2", amount: eur(200), date: date("2026-12-07"), reversesID: "m2"))
        }
        try plan.pay(.init(id: "m4", amount: eur(700), date: date("2026-12-08")))
        #expect(plan.remaining == .zero)
        #expect(plan.status(today: date("2027-01-15")) == .settled)
    }
}
