import Testing
@testable import MoneyKit

@Suite("MoneyKit — στρογγυλοποίηση, μορφοποίηση, parsing")
struct MoneyKitTests {

    @Test("BR-M-03 — half-up σε ακέραια αριθμητική")
    func halfUp() throws {
        #expect(try Rounding.mulDivHalfUp(5, 5_000, 10_000) == 3)        // 0,05 × 50% = 0,025 → 0,03
        #expect(try Rounding.mulDivHalfUp(400_000, 6_000, 10_000) == 240_000)
        #expect(try Rounding.mulDivHalfUp(2, 2_400, 10_000) == 0)        // 0,0048 → 0
        #expect(try Rounding.mulDivHalfUp(3, 2_400, 10_000) == 1)        // 0,0072 → 0,01
        #expect(try Rounding.mulDivHalfUp(0, 6_000, 10_000) == 0)
    }

    @Test("BR-M-03 — σφάλματα: αρνητικά, διαίρεση με 0, overflow")
    func roundingErrors() {
        #expect(throws: MoneyError.negativeOperand) { try Rounding.mulDivHalfUp(-1, 1, 1) }
        #expect(throws: MoneyError.divisionByZero) { try Rounding.mulDivHalfUp(1, 1, 0) }
        #expect(throws: MoneyError.overflow) { try Rounding.mulDivHalfUp(Int64.max, 2, 1) }
    }

    @Test("T-BL-08 — μέγιστο ποσό × 100% χωρίς overflow")
    func maxAmount() throws {
        let m = Money.maxAbsolute
        #expect(try Rounding.apply(.full, to: m) == m)
    }

    @Test("BR-M-02 — όρια ποσοστού")
    func rateBounds() throws {
        #expect(throws: MoneyError.invalidRate(10_001)) { try BasisPoints(10_001) }
        #expect(throws: MoneyError.invalidRate(-1)) { try BasisPoints(-1) }
        #expect(try BasisPoints(6_000).complement == BasisPoints(4_000))
    }

    @Test("BR-M-05 — ελληνική μορφή ποσών και ποσοστών")
    func formatting() throws {
        #expect(GreekFormat.money(.cents(480_000)) == "4.800,00 €")
        #expect(GreekFormat.money(.cents(5)) == "0,05 €")
        #expect(GreekFormat.money(.cents(-8_000)) == "-80,00 €")
        #expect(GreekFormat.money(.cents(123_456_789)) == "1.234.567,89 €")
        #expect(GreekFormat.money(.zero) == "0,00 €")
        #expect(GreekFormat.percent(try BasisPoints(6_000)) == "60%")
        #expect(GreekFormat.percent(try BasisPoints(6_250)) == "62,5%")
        #expect(GreekFormat.percent(try BasisPoints(3_333)) == "33,33%")
        #expect(GreekFormat.percent(try BasisPoints(1_205)) == "12,05%")
        #expect(GreekFormat.share(try BasisPoints(6_000), .cents(480_000)) == "60% · 4.800,00 €")
    }

    @Test("BR-M-06 / T-BL-22 — ανάγνωση ποσών", arguments: [
        ("4000", ParsedAmount.amount(.cents(400_000))),
        ("4.000", .amount(.cents(400_000))),
        ("4000€", .amount(.cents(400_000))),
        ("4.000 €", .amount(.cents(400_000))),
        ("80 ευρώ", .amount(.cents(8_000))),
        ("4.000,50", .amount(.cents(400_050))),
        ("4000,5", .amount(.cents(400_050))),
        ("1.234.567,89", .amount(.cents(123_456_789))),
        ("4,000", .ambiguous([.cents(400_000), .cents(400)])),
        ("80.50", .ambiguous([.cents(8_050)])),
        ("", .invalid),
        ("-80", .invalid),
        ("abc", .invalid),
        ("4.00.0", .invalid),
        ("4,000,50", .invalid),
    ])
    func parsing(input: String, expected: ParsedAmount) {
        #expect(MoneyParser.parse(input) == expected)
    }
}
