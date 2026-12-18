// MoneyKit — Ελληνική μορφοποίηση (BR-M-05)
// Υλοποιείται χειροκίνητα (χωρίς Locale) ώστε να είναι ίδια σε iOS, Linux και Windows.

public enum GreekFormat {
    /// `1.234,56 €`, `-80,00 €`, `0,05 €`.
    public static func money(_ m: Money) -> String {
        let negative = m.cents < 0
        let magnitude = m.cents.magnitude          // UInt64: ασφαλές και για Int64.min
        let euros = magnitude / 100
        let cents = magnitude % 100
        let centsText = cents < 10 ? "0\(cents)" : "\(cents)"
        return (negative ? "-" : "") + groupThousands(euros) + "," + centsText + " €"
    }

    /// `60%`, `62,5%`, `33,33%`, `0%`, `100%`.
    public static func percent(_ bp: BasisPoints) -> String {
        let whole = bp.value / 100
        let fraction = bp.value % 100
        if fraction == 0 { return "\(whole)%" }
        if fraction % 10 == 0 { return "\(whole),\(fraction / 10)%" }
        return "\(whole),\(fraction < 10 ? "0" : "")\(fraction)%"
    }

    /// Ποσοστό πριν από ποσό: `60% · 4.800,00 €`.
    public static func share(_ bp: BasisPoints, _ amount: Money) -> String {
        "\(percent(bp)) · \(money(amount))"
    }

    static func groupThousands(_ value: UInt64) -> String {
        let digits = Array(String(value))
        var out = ""
        for (i, d) in digits.enumerated() {
            if i > 0 && (digits.count - i) % 3 == 0 { out.append(".") }
            out.append(d)
        }
        return out
    }
}
