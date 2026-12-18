---
name: financial-business-logic
description: Use whenever code or a decision in My Finance & TerraHomes computes or classifies money — agent commissions and percentages, office share, external collaborations, deposits (receipt, offset, refund), VAT/EXTRA, installment payments, production/accrued/collected figures, monthly reports or the consolidated personal+business view. Also use before changing any BR-* rule or when a number in the app looks wrong.
---

# financial-business-logic

Ορίζεις **τι** υπολογίζεται και **πότε**. Υλοποιείς τους υπολογισμούς στο Swift package `DomainCore` (με `MoneyKit`) ως καθαρές, ντετερμινιστικές συναρτήσεις. Κανείς άλλος (UI, βάση, AI) δεν «σκέφτεται» χρήματα.

## Πηγές

1. `docs/BUSINESS_RULES.md` — **πηγή αλήθειας**. Κάθε συνάρτηση αναφέρει το BR-* που υλοποιεί.
2. `docs/PROJECT_SPEC.md` §5 — εξισώσεις E1–E11.
3. `docs/DECISIONS.md` — τα Q-01/02/04/05 είναι εγκεκριμένα (fee = καθαρό, ποσοστό ημ. κλεισίματος, owner = agent χωρίς payout, υπερείσπραξη με ειδοποίηση)· τα υπόλοιπα ανοιχτά (π.χ. Q-03, Q-06) **μην** τα απαντάς μόνος σου — χρησιμοποίησε την προτεινόμενη τιμή και σημείωσέ το.

## Θεμέλια

```swift
public struct Money: Hashable, Comparable, Sendable, Codable { public let cents: Int64 }
public struct BasisPoints: Hashable, Sendable, Codable { public let value: Int }   // 0...10000

/// BR-M-03: R(a·b/c) half-up, a,b ≥ 0, c > 0, overflow → throw
public func mulDivHalfUp(_ a: Int64, _ b: Int64, _ c: Int64) throws -> Int64 {
    let (ab, o1) = a.multipliedReportingOverflow(by: b);      guard !o1 else { throw MoneyError.overflow }
    let (num, o2) = ab.multipliedReportingOverflow(by: 2);    guard !o2 else { throw MoneyError.overflow }
    let (n2, o3) = num.addingReportingOverflow(c);            guard !o3 else { throw MoneyError.overflow }
    return n2 / (2 * c)
}
```
- Ποτέ `Double`, `Float`, `NSNumber` αριθμητική, ούτε `Decimal` → `Double`.
- Στρογγυλοποίηση **μία φορά**, στο τέλος, μόνο στον πολλαπλασιασμό με ποσοστό. Το συμπλήρωμα με **αφαίρεση** (BR-M-04).
- Καμία `Date()` μέσα σε υπολογισμό· η «σημερινή ημέρα Αθήνας» έρχεται από `Clock`.

## Βασικοί υπολογισμοί (υπογραφές-στόχος)

| Συνάρτηση | Κανόνας | Σημείωση |
|---|---|---|
| `CommissionCalculator.split(fee:rate:collaborations:) -> SideSplit` | BR-FE-01/02, BR-CO-02/03 | throw αν Σ collab > agentGross |
| `Production.forAgent(_:month:sides:) -> Money` | BR-FE-04, BR-TH-06/08/09 | μόνο `agreed`, deal `active/finalized`, `closing_date` στον μήνα |
| `VAT.fromNet(_:rate:)`, `VAT.fromTotal(_:rate:)` | BR-EX-02/03 | default 2400 bp |
| `DepositLedger.available` / `.validate(draft)` | BR-DP-02/05/06 | offset ≤ min(available, outstanding) |
| `PlanBalance.remaining` / `.status(today:)` | BR-PF-02/03/04 | υπερπληρωμή = error |
| `MonthlyReport.build(month:snapshot:) -> MonthlyReport` | §11 BUSINESS_RULES | όλοι οι ενεργοί agents, φθίνουσα, ισοβαθμία αλφαβητικά |
| `Consolidated.result(...)` | BR-CN-01…05 | εξαιρεί transfers, προκαταβολές, ΦΠΑ |
| `RateResolver.rate(agent:dealType:on:)` | BR-RT-02 | max(effective_from) ≤ closing_date |

## Διαδικασία εργασίας

1. Εντόπισε το BR-* (ή τα BR-*). Αν ο κανόνας λείπει ή είναι αμφίσημος **και επηρεάζει ποσά**, γράψε ερώτηση Q-NN στο DECISIONS.md και ζήτα μόνο αυτή τη διευκρίνιση.
2. Γράψε **πρώτα** το test με τα αριθμητικά του παραδείγματος (`financial-qa-testing`).
3. Υλοποίησε στο `DomainCore` ως pure function ή validator που επιστρέφει `DomainError` με ελληνικό μήνυμα.
4. Βεβαιώσου ότι ο αντίστοιχος περιορισμός υπάρχει και στη βάση (`finance-database-architect`).
5. Τρέξε `swift test` (λειτουργεί και σε Windows).
6. Ενημέρωσε BUSINESS_RULES.md (αν άλλαξε κάτι εγκεκριμένο) και CHANGELOG.md.

## Δουλεμένα παραδείγματα (πρέπει να περνούν πάντα)

| Σενάριο | Είσοδος | Αποτέλεσμα |
|---|---|---|
| Α | 1 agent, buyer 4.000 + seller 4.000, 60% | παραγωγή 8.000 · `60% · 4.800,00 €` · γραφείο `40% · 3.200,00 €` |
| Β | Agent Α buyer 4.000, Agent Β seller 4.000, 60% | Α: 4.000/2.400 · Β: 4.000/2.400 · γραφείο 3.200 |
| Γ | 8.000, 60%, συνεργασία 1.000 | agentGross 4.800 · agentNet 3.800 · γραφείο 3.200 · παραγωγή 8.000 |
| Δ | 2 πινακάκια ίδιου ακινήτου | 1 συναλλαγή, παραγωγή 8.000 συνολικά |
| Ε | +5.000, offset 4.000, refund 1.000 | available 0 · fee receipt 4.000 · έσοδα ledger 0 |
| ΣΤ | net 1.000 / total 1.240 | 1.000 + 240 = 1.240 και αντίστροφα· total 100 ⇒ 80,65 + 19,35 |
| Ζ | plan 1.000, πληρωμές 300 + 200 | remaining 500 |
| Rounding | fee 0,05 €, 50% | agent 0,03 · γραφείο 0,02 |

## Τέσσερα μεγέθη που ΔΕΝ συγχέονται

| Μέγεθος | Πηγή | Μήνας |
|---|---|---|
| Παραγωγή | `fee` πλευρών | closing_date |
| Δεδουλευμένα | `fee` πλευρών οριστικοποιημένων | contract_date |
| Εισπραχθέντα | `th_fee_receipt` | received_on |
| Πληρωμένα | payouts agents / συνεργατών | paid_on |

Και επιπλέον: **Προγραμματισμένα** (plan items) ≠ **Πραγματικά** (movements). **Προκαταβολές** = υπό διαχείριση, ποτέ έσοδο. **ΦΠΑ** = υποχρέωση, ποτέ κέρδος.

## Κανόνες ελέγχου

- [ ] Κάθε δημόσια συνάρτηση έχει test με το BR-ID στο όνομα.
- [ ] `agentGross + office == fee` (property test).
- [ ] Καμία συνάρτηση δεν διαβάζει παραγωγή από submissions.
- [ ] Άγνωστη πλευρά (`unknown`) δεν μετατρέπεται ποτέ σε 0 — επιστρέφεται ως `nil`/`.unknown` και το UI τη δείχνει «— μη καταχωρημένη».
- [ ] Αλλαγή ποσοστού δεν αλλάζει αποτέλεσμα παλιάς πλευράς (χρησιμοποιείται snapshot).
- [ ] Τα σύνολα αναφοράς ισούνται με Σ των γραμμών τους (reconciliation test).

## Απαγορεύσεις

- Αυτόματη μετατροπή προκαταβολής σε έσοδο.
- Αυτόματη οικονομική μεταβολή χωρίς `ConfirmationToken` (standard/elevated).
- Μείωση μεριδίου γραφείου λόγω συνεργασίας.
- Εφαρμογή νέου ποσοστού σε υπάρχουσες πλευρές χωρίς ρητή, elevated επιβεβαίωση.
- Αλλαγή εγκεκριμένου κανόνα «για να απλοποιηθεί ο κώδικας».
- Υπολογισμός με ποσοστό γραφείου ως ανεξάρτητο πολλαπλασιασμό (`fee × 40%`) — πάντα `fee − agentGross`.

## Συνεργασία

- → `finance-database-architect`: κάθε αναλλοίωτη ιδιότητα γίνεται και constraint.
- → `financial-qa-testing`: κάθε κανόνας γίνεται test πριν τον κώδικα.
- → `swiftui-ios-engineer`: παρέχεις έτοιμα `SideSplit`, `MonthlyReport` κ.λπ.· το UI μόνο μορφοποιεί.
- → `greek-data-ingestion-ai`: ο βοηθός καλεί τις δικές σου συναρτήσεις· δεν υπολογίζει.
