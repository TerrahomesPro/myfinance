// MoneyKit — BasisPoints και στρογγυλοποίηση
// BR-M-02: ποσοστά σε basis points (6000 = 60,00%).
// BR-M-03: ROUND_HALF_UP μία φορά, με ακέραια αριθμητική.
// BR-M-04: το συμπλήρωμα υπολογίζεται πάντα με αφαίρεση.

/// Ποσοστό σε μονάδες βάσης: 0…10000 (0,00% … 100,00%).
public struct BasisPoints: Hashable, Comparable, Sendable, Codable, CustomStringConvertible {
    public let value: Int

    public static let full = BasisPoints(unchecked: 10_000)
    public static let zero = BasisPoints(unchecked: 0)
    /// Συντελεστής ΦΠΑ 24% (BR-EX).
    public static let greekStandardVAT = BasisPoints(unchecked: 2_400)

    public init(_ value: Int) throws(MoneyError) {
        guard (0...10_000).contains(value) else { throw .invalidRate(value) }
        self.value = value
    }

    private init(unchecked value: Int) { self.value = value }

    /// 100% − self. Π.χ. agent 60% ⇒ γραφείο 40%.
    public var complement: BasisPoints { BasisPoints(unchecked: 10_000 - value) }

    public static func < (lhs: BasisPoints, rhs: BasisPoints) -> Bool { lhs.value < rhs.value }

    /// `60%`, `62,5%`, `33,33%` (BR-M-05).
    public var description: String { GreekFormat.percent(self) }
}

public enum Rounding {
    /// R(a·b / c) με στρογγυλοποίηση half-up, για a ≥ 0, b ≥ 0, c > 0.
    /// Υλοποίηση: (2·a·b + c) / (2·c) — ίδιος τύπος με το SQL του DATABASE_BLUEPRINT.
    public static func mulDivHalfUp(_ a: Int64, _ b: Int64, _ c: Int64) throws(MoneyError) -> Int64 {
        guard c > 0 else { throw .divisionByZero }
        guard a >= 0, b >= 0 else { throw .negativeOperand }
        let (ab, o1) = a.multipliedReportingOverflow(by: b)
        guard !o1 else { throw .overflow }
        let (twoAB, o2) = ab.multipliedReportingOverflow(by: 2)
        guard !o2 else { throw .overflow }
        let (numerator, o3) = twoAB.addingReportingOverflow(c)
        guard !o3 else { throw .overflow }
        let (twoC, o4) = c.multipliedReportingOverflow(by: 2)
        guard !o4 else { throw .overflow }
        return numerator / twoC
    }

    /// Ποσό × ποσοστό, στρογγυλεμένο στο λεπτό (half-up). Μόνο για ποσά ≥ 0.
    public static func apply(_ rate: BasisPoints, to amount: Money) throws(MoneyError) -> Money {
        Money(cents: try mulDivHalfUp(amount.cents, Int64(rate.value), 10_000))
    }
}
