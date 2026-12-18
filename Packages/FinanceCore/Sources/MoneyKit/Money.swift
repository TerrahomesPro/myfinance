// MoneyKit — Money
// BR-M-01: όλα τα ποσά σε EUR, ακέραια λεπτά (Int64). Κανένα Float/Double.

/// Ποσό σε ευρώ, αποθηκευμένο ως ακέραια λεπτά.
/// Οι τελεστές `+`/`-` σταματούν την εκτέλεση σε overflow (ασφαλέστερο από λάθος ποσό).
/// Για εισόδους χρήστη χρησιμοποιείται `Money.validated(cents:)` με όριο `Money.maxAbsolute`.
public struct Money: Hashable, Comparable, Sendable, Codable, CustomStringConvertible {
    public let cents: Int64

    /// Μέγιστη απόλυτη τιμή που δέχεται η εφαρμογή: 999.999.999.999,99 €.
    /// Αφήνει περιθώριο ώστε `cents × 10000 × 2` να μη ξεπερνά το Int64.
    public static let maxAbsolute = Money(cents: 99_999_999_999_999)

    public static let zero = Money(cents: 0)

    public init(cents: Int64) { self.cents = cents }

    public static func cents(_ value: Int64) -> Money { Money(cents: value) }

    /// Ολόκληρα ευρώ, π.χ. `Money.euros(4_000)` = 4.000,00 €.
    public static func euros(_ value: Int64) -> Money { Money(cents: value * 100) }

    /// Επικύρωση ορίων για ποσά που έρχονται από τον χρήστη ή από parsing.
    public static func validated(cents: Int64) throws(MoneyError) -> Money {
        guard cents >= -maxAbsolute.cents, cents <= maxAbsolute.cents else { throw .outOfRange }
        return Money(cents: cents)
    }

    public var isZero: Bool { cents == 0 }
    public var isNegative: Bool { cents < 0 }
    public var isPositive: Bool { cents > 0 }

    public static func + (lhs: Money, rhs: Money) -> Money { Money(cents: lhs.cents + rhs.cents) }
    public static func - (lhs: Money, rhs: Money) -> Money { Money(cents: lhs.cents - rhs.cents) }
    public static prefix func - (value: Money) -> Money { Money(cents: -value.cents) }
    public static func += (lhs: inout Money, rhs: Money) { lhs = lhs + rhs }
    public static func -= (lhs: inout Money, rhs: Money) { lhs = lhs - rhs }
    public static func < (lhs: Money, rhs: Money) -> Bool { lhs.cents < rhs.cents }

    public static func min(_ a: Money, _ b: Money) -> Money { a < b ? a : b }
    public static func max(_ a: Money, _ b: Money) -> Money { a < b ? b : a }

    /// Ελληνική μορφή, π.χ. `4.800,00 €` (BR-M-05).
    public var description: String { GreekFormat.money(self) }
}

extension Sequence where Element == Money {
    public func sum() -> Money { reduce(.zero, +) }
}

public enum MoneyError: Error, Equatable, Sendable {
    case overflow
    case outOfRange
    case negativeOperand
    case invalidRate(Int)
    case divisionByZero
}
