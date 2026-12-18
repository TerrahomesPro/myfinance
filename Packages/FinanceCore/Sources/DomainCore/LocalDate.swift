// DomainCore — Επιχειρηματικές ημερομηνίες (D-018)
// Ημερομηνία χωρίς ώρα, ήδη στη ζώνη Europe/Athens. Η μετατροπή από στιγμή (Date/UTC)
// σε LocalDate γίνεται ΜΟΝΟ στο όριο της εφαρμογής (Clock), όχι εδώ.

public struct LocalDate: Hashable, Comparable, Sendable, Codable, CustomStringConvertible {
    public let year: Int
    public let month: Int
    public let day: Int

    public init(_ year: Int, _ month: Int, _ day: Int) throws(DomainError) {
        guard (1900...2999).contains(year), (1...12).contains(month),
              (1...LocalDate.daysIn(year: year, month: month)).contains(day) else {
            throw .invalidDate("\(year)-\(month)-\(day)")
        }
        self.year = year; self.month = month; self.day = day
    }

    /// Ανάγνωση ISO 8601 `YYYY-MM-DD` (μορφή αποθήκευσης στη βάση).
    public init(iso: String) throws(DomainError) {
        let parts = iso.split(separator: "-")
        guard parts.count == 3, parts[0].count == 4, parts[1].count == 2, parts[2].count == 2,
              let y = Int(parts[0]), let m = Int(parts[1]), let d = Int(parts[2]) else {
            throw .invalidDate(iso)
        }
        try self.init(y, m, d)
    }

    public var iso: String {
        func pad(_ v: Int) -> String { v < 10 ? "0\(v)" : "\(v)" }
        return "\(year)-\(pad(month))-\(pad(day))"
    }
    public var description: String { iso }

    public var yearMonth: YearMonth { YearMonth(year: year, month: month) }

    public static func < (a: LocalDate, b: LocalDate) -> Bool {
        (a.year, a.month, a.day) < (b.year, b.month, b.day)
    }

    /// Αριθμός ημερών από 1970-01-01 (αλγόριθμος H. Hinnant, days_from_civil).
    public var dayNumber: Int {
        let y = month <= 2 ? year - 1 : year
        let era = (y >= 0 ? y : y - 399) / 400
        let yoe = y - era * 400
        let mp = (month + 9) % 12
        let doy = (153 * mp + 2) / 5 + day - 1
        let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy
        return era * 146_097 + doe - 719_468
    }

    public func days(to other: LocalDate) -> Int { other.dayNumber - dayNumber }

    public static func isLeap(_ y: Int) -> Bool { (y % 4 == 0 && y % 100 != 0) || y % 400 == 0 }

    public static func daysIn(year: Int, month: Int) -> Int {
        switch month {
        case 2: return isLeap(year) ? 29 : 28
        case 4, 6, 9, 11: return 30
        default: return 31
        }
    }
}

public struct YearMonth: Hashable, Comparable, Sendable, Codable, CustomStringConvertible {
    public let year: Int
    public let month: Int
    public init(year: Int, month: Int) { self.year = year; self.month = month }

    public var firstDay: LocalDate { try! LocalDate(year, month, 1) }                 // έγκυρο εξ ορισμού
    public var lastDay: LocalDate { try! LocalDate(year, month, LocalDate.daysIn(year: year, month: month)) }
    public func contains(_ date: LocalDate) -> Bool { date.year == year && date.month == month }
    public var description: String { month < 10 ? "\(year)-0\(month)" : "\(year)-\(month)" }
    public static func < (a: YearMonth, b: YearMonth) -> Bool { (a.year, a.month) < (b.year, b.month) }
}
