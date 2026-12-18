// MoneyKit — Ανάγνωση ποσών από κείμενο (BR-M-06)
// Δέχεται ελληνική μορφή: «4000», «4.000», «4000,00», «4.000,50», «4.000 €», «80 ευρώ».
// Αμφίσημα (π.χ. «4,000» ή «80.50») ΔΕΝ μαντεύονται: επιστρέφονται ως .ambiguous
// ώστε το UI / ο Βοηθός να ρωτήσει τον χρήστη.

public enum ParsedAmount: Equatable, Sendable {
    case amount(Money)
    /// Πιθανές ερμηνείες, με σειρά πιθανότητας. Ο χρήστης επιλέγει.
    case ambiguous([Money])
    case invalid
}

public enum MoneyParser {
    public static func parse(_ raw: String) -> ParsedAmount {
        var text = raw.lowercased()
        for token in ["€", "ευρώ", "ευρω", "eur", "euro"] {
            text = text.replacingAll(token, with: "")
        }
        text = String(text.filter { !$0.isWhitespace })
        guard !text.isEmpty, text.allSatisfy({ $0.isASCIIDigit || $0 == "." || $0 == "," }),
              text.first!.isASCIIDigit else { return .invalid }

        let dots = text.filter { $0 == "." }.count
        let commas = text.filter { $0 == "," }.count

        switch (dots > 0, commas > 0) {
        case (false, false):
            return euros(text, decimals: "")
        case (true, true):
            // «4.000,50»: η τελευταία κόμμα είναι υποδιαστολή, οι τελείες χιλιάδες.
            guard commas == 1, let commaIndex = text.lastIndex(of: ","),
                  !text[commaIndex...].contains(".") else { return .invalid }
            let integerPart = String(text[..<commaIndex])
            let decimalPart = String(text[text.index(after: commaIndex)...])
            guard validThousandsGrouping(integerPart, separator: "."), (1...2).contains(decimalPart.count) else {
                return .invalid
            }
            return euros(integerPart.replacingAll(".", with: ""), decimals: decimalPart)
        case (false, true):
            let parts = text.split(separator: ",", omittingEmptySubsequences: false).map(String.init)
            if parts.count == 2, (1...2).contains(parts[1].count), !parts[0].isEmpty {
                return euros(parts[0], decimals: parts[1])                       // «80,5» «4000,00»
            }
            if validThousandsGrouping(text, separator: ",") {
                // «4,000»: αγγλικές χιλιάδες ή λάθος; Ρωτάμε.
                let asThousands = euros(text.replacingAll(",", with: ""), decimals: "")
                if parts.count == 2, case .amount(let t) = asThousands,
                   case .amount(let d) = euros(parts[0], decimals: String(parts[1].prefix(2))) {
                    return .ambiguous([t, d])
                }
                if case .amount(let t) = asThousands { return .ambiguous([t]) }
            }
            return .invalid
        case (true, false):
            if validThousandsGrouping(text, separator: ".") {
                return euros(text.replacingAll(".", with: ""), decimals: "")       // «4.000» «1.234.567»
            }
            let parts = text.split(separator: ".", omittingEmptySubsequences: false).map(String.init)
            if parts.count == 2, (1...2).contains(parts[1].count), !parts[0].isEmpty,
               case .amount(let d) = euros(parts[0], decimals: parts[1]) {
                return .ambiguous([d])                                             // «80.50» — αγγλική υποδιαστολή;
            }
            return .invalid
        }
    }

    /// Ακέραιο μέρος + 0–2 δεκαδικά ψηφία ⇒ Money (με έλεγχο ορίων).
    static func euros(_ integerDigits: String, decimals: String) -> ParsedAmount {
        guard !integerDigits.isEmpty, integerDigits.allSatisfy(\.isASCIIDigit),
              decimals.count <= 2, decimals.allSatisfy(\.isASCIIDigit),
              integerDigits.count <= 13, let whole = Int64(integerDigits) else { return .invalid }
        let fraction = decimals.isEmpty ? 0 : Int64(decimals.count == 1 ? decimals + "0" : decimals)!
        guard let money = try? Money.validated(cents: whole * 100 + fraction) else { return .invalid }
        return .amount(money)
    }

    /// «1.234.567»: πρώτη ομάδα 1–3 ψηφία, οι υπόλοιπες ακριβώς 3, τουλάχιστον ένα διαχωριστικό.
    static func validThousandsGrouping(_ text: String, separator: Character) -> Bool {
        let groups = text.split(separator: separator, omittingEmptySubsequences: false)
        guard groups.count >= 2, let first = groups.first, (1...3).contains(first.count) else { return false }
        return groups.dropFirst().allSatisfy { $0.count == 3 } && groups.allSatisfy { $0.allSatisfy(\.isASCIIDigit) }
    }
}

extension Character {
    var isASCIIDigit: Bool { isASCII && isNumber }
}

extension String {
    /// Αντικατάσταση χωρίς Foundation (λειτουργεί ίδια σε όλες τις πλατφόρμες).
    func replacingAll(_ target: String, with replacement: String) -> String {
        guard !target.isEmpty else { return self }
        var result = ""
        var remaining = self[...]
        while let range = remaining.firstRange(of: target) {
            result += remaining[..<range.lowerBound]
            result += replacement
            remaining = remaining[range.upperBound...]
        }
        result += remaining
        return result
    }
}
