# ARCHITECTURE — My Finance & TerraHomes

| Πεδίο | Τιμή |
|---|---|
| Έκδοση | 0.1 (Φάση 1 — προς έγκριση) |
| Πλατφόρμα | iOS 26.0+, iPhone 15 Pro Max και νεότερα |
| Γλώσσα / UI | Swift 6 (strict concurrency), SwiftUI |
| Μοτίβο | MVVM + Use Cases (Commands/Queries) + Repositories |
| Σχετικά | DATABASE_BLUEPRINT.md, SECURITY.md, DECISIONS.md |

> **Ενημέρωση 2026-12-18 (D-020):** Η εφαρμογή θα γίνει **web εφαρμογή (PWA)** στην αρχική οθόνη του iPhone, όχι native Swift. Όπου το παρόν έγγραφο αναφέρει Swift, SwiftUI, GRDB/SQLCipher, Keychain, Foundation Models, XcodeGen ή TestFlight, ισχύει το **WEB_PLATFORM.md**. Οι επιχειρησιακοί κανόνες, το σχήμα της βάσης και η ροή επιβεβαιώσεων δεν αλλάζουν.

---

## 1. Αρχές

1. **Η οικονομική λογική είναι pure Swift, χωρίς UI, χωρίς βάση, χωρίς Apple-only frameworks** ⇒ τεστάρεται παντού, ακόμη και σε Windows.
2. **Ένα σημείο εγγραφής**: κάθε μεταβολή περνά από `Command` του `DomainCore` → validation → ένα DB transaction → audit. Ούτε το UI ούτε ο AI Assistant γράφουν απευθείας στη βάση.
3. **Υπολογιζόμενα, όχι αποθηκευμένα σύνολα**: υπόλοιπα, παραγωγή, εκκρεμότητες υπολογίζονται από κινήσεις.
4. **Offline-first, zero network** για οικονομικά δεδομένα· η εφαρμογή δεν δηλώνει καν network entitlement πέρα από τα default.
5. **Fail closed**: αν δεν ανοίξει σωστά η κρυπτογραφημένη βάση ή αποτύχει έλεγχος ακεραιότητας, η εφαρμογή δεν γράφει τίποτα.

## 2. Επίπεδα και modules

```
┌──────────────────────────────────────────────────────────────────┐
│ App target (iOS)  — SwiftUI Views, ViewModels (@Observable),      │
│                     Navigation, Theme, Localizable (el)           │
├──────────────────────────────────────────────────────────────────┤
│ Feature modules  — PersonalFeature, TerraHomesFeature,            │
│                     DepositsFeature, ReportsFeature,              │
│                     AssistantFeature, SettingsFeature             │
├───────────────┬───────────────────────┬──────────────────────────┤
│ SecurityKit   │ Persistence (GRDB +   │ IngestionKit             │
│ (Keychain,    │ SQLCipher, Migrations,│ (Viber parser, Greek     │
│ LocalAuth,    │ Repositories, Backup) │ normalizer, intent rules,│
│ PIN, Crypto)  │                       │ Speech/FM adapters)      │
├───────────────┴───────────────────────┴──────────────────────────┤
│ DomainCore — Entities, Commands, Queries, Validators, Calculators │
│              (Commission, Deposit, Plan, VAT, Reports, Matching)  │
├──────────────────────────────────────────────────────────────────┤
│ MoneyKit — Money(Int64 cents), BasisPoints, Rounding, Formatting  │
└──────────────────────────────────────────────────────────────────┘
```

| Module | Τύπος | Εξαρτήσεις | Χτίζεται σε Windows; |
|---|---|---|---|
| `MoneyKit` | SwiftPM library | καμία | **Ναι** (`swift test`) |
| `DomainCore` | SwiftPM library | MoneyKit | **Ναι** |
| `IngestionKit` (core) | SwiftPM library | DomainCore | **Ναι** (parser/κανόνες) |
| `Persistence` | SwiftPM library | DomainCore, GRDB(+SQLCipher) | Μερικώς (GRDB με απλό SQLite για tests· SQLCipher μόνο σε Apple) |
| `SecurityKit` | SwiftPM library | Security, LocalAuthentication, CryptoKit | Όχι (Apple-only)· πίσω από protocols |
| Features + App | Xcode target | όλα | Όχι — απαιτεί Mac/Xcode |

### 2.1 Ροή εγγραφής (Command)

```
View ─tap─▶ ViewModel ─build draft─▶ DomainCore.Validator ──errors──▶ View
                                   └─ok─▶ Preview (τι θα γίνει, ποσά)
User confirms (standard/elevated) ─▶ ConfirmationToken
ViewModel ─▶ CommandHandler.execute(cmd, token)
              └─ Persistence.write { db in            // ένα transaction
                   repo.insert(...)                    // triggers = 2η γραμμή άμυνας
                   audit.append(...)                   // ίδιο transaction
                 }
           ◀─ Result<Receipt, DomainError> ─ ViewModel ─▶ View (+ undo = αντιλογισμός)
```

- `ConfirmationToken` δημιουργείται μόνο από το UI confirmation component (και, για elevated, μόνο μετά από επιτυχές `LAContext.evaluatePolicy`). Τα Commands υψηλού κινδύνου απαιτούν token επιπέδου `elevated` στον τύπο τους (compile-time).
- Το AI Assistant παράγει **μόνο** `CommandDraft`· δεν έχει πρόσβαση σε `CommandHandler` χωρίς token.

### 2.2 Ροή ανάγνωσης (Query)

`Query` → `Persistence.read` → DTO → `DomainCore` calculators (π.χ. `CommissionCalculator.split`) → ViewModel. Οι αναφορές υπολογίζονται στο DomainCore πάνω σε raw rows ώστε να τεστάρονται χωρίς βάση. Live ενημέρωση με `GRDB.ValueObservation`.

## 3. Βασικοί τύποι DomainCore (ενδεικτικά)

```swift
public struct Money: Hashable, Comparable, Sendable { public let cents: Int64 }
public struct BasisPoints: Hashable, Sendable { public let value: Int }      // 0...10000
public enum Rounding { static func halfUp(_ a: Int64, times b: Int64, over c: Int64) throws -> Int64 }

public struct SideSplit: Sendable {           // αποτέλεσμα BR-FE / BR-CO
  public let fee: Money, agentRate: BasisPoints
  public let agentGross: Money, office: Money, collaborations: Money, agentNet: Money
}
public enum CommissionCalculator { static func split(fee:rate:collaborations:) throws -> SideSplit }
public enum VAT { static func fromNet(_:) -> VatBreakdown; static func fromTotal(_:) -> VatBreakdown }
public struct DepositLedger { func available() -> Money; func validate(_ m: DepositMovementDraft) throws }
public enum SubmissionMatcher { static func candidates(for: ParsedSubmission, in: [DealSnapshot]) -> [MatchCandidate] }
```

Όλες οι συναρτήσεις είναι deterministic, χωρίς `Date()` μέσα τους (η «σημερινή ημέρα Αθήνας» δίνεται ως παράμετρος από `Clock`).

## 4. Δομή φακέλων (repository)

```
my-finance-terrahomes/
├── docs/                      ← επίσημη τεκμηρίωση (8 αρχεία)
├── skills/                    ← 6 Skills (SKILL.md)
├── Packages/
│   └── FinanceCore/           ← ένα SwiftPM package, πολλά targets
│       ├── Package.swift
│       ├── Sources/MoneyKit/
│       ├── Sources/DomainCore/
│       ├── Sources/IngestionKit/
│       ├── Sources/Persistence/
│       ├── Sources/SecurityKit/      (#if canImport(Security))
│       └── Tests/{MoneyKitTests,DomainCoreTests,IngestionKitTests,PersistenceTests}/
├── App/
│   ├── project.yml            ← XcodeGen: το .xcodeproj παράγεται, δεν το επεξεργαζόμαστε
│   ├── MyFinance/             ← App entry, Features, Resources, el.lproj / Localizable.xcstrings
│   └── MyFinanceUITests/
├── tools/                     ← scripts (έλεγχος schema κ.λπ.)
├── .github/workflows/         ← CI: Linux/Windows για core, macOS για iOS build
└── README.md
```

Επιλογή **XcodeGen** (`project.yml`): το Xcode project περιγράφεται σε απλό YAML που επεξεργάζεται από Windows χωρίς conflicts· στο Mac τρέχει `xcodegen generate`.

## 5. UI / Navigation

- `TabView` 5 tabs: **Επισκόπηση** (ενοποιημένο dashboard), **Προσωπικά**, **TerraHomes**, **Αναφορές**, **Βοηθός**. Ρυθμίσεις από το avatar στο Επισκόπηση.
- `NavigationStack` ανά tab με typed `NavigationPath` (deep links από τον βοηθό).
- Κεντρικό κουμπί «+» (Quick Add) σε κάθε tab: Έξοδο, Έσοδο, Πληρωμή προγραμματισμένου, Συναλλαγή, Προκαταβολή, Επικόλληση πινακίου.
- Theme: ανθρακί/μαύρο/λευκό/γκρι, `Color.income` (πράσινο), `Color.expense` (κόκκινο), SF Pro Rounded για μεγάλους αριθμούς με `monospacedDigit()`.
- Responsive: `ViewThatFits`, size classes, Dynamic Type έως AX3, ελάχιστο touch target 44pt, VoiceOver labels με ποσά σε φυσική ανάγνωση.
- Lock overlay (`PrivacyShieldView`) σε `scenePhase != .active`.

## 6. Ανάπτυξη από Windows και μεταφορά σε Mac

### 6.1 Τι γίνεται ρεαλιστικά σε Windows

| Εργασία | Εργαλείο σε Windows | Σημείωση |
|---|---|---|
| Επεξεργασία κώδικα/εγγράφων | VS Code + επέκταση Swift (swiftlang) | Syntax, SourceKit-LSP για τα SwiftPM targets |
| Build + tests MoneyKit/DomainCore/IngestionKit | **Swift toolchain για Windows** (swift.org) — `swift build`, `swift test` | Η επαλήθευση της οικονομικής λογικής γίνεται τοπικά |
| Tests Persistence με απλό SQLite | GRDB σε Windows/Linux (υποστηρίζεται από 7.10) — επαλήθευση στη Φάση 4 | Χωρίς SQLCipher· ελέγχει schema/triggers |
| Έλεγχος schema | Python 3 + `tools/schema_smoke_test.py` | Τρέχει ήδη |
| Git / GitHub | Git for Windows | |
| iOS build, SwiftUI previews, Simulator, signing | **Δεν γίνεται** σε Windows | Απαιτεί macOS + Xcode |

### 6.2 Επιλογές για το native build (από τη φθηνότερη)

1. **GitHub Actions macOS runner** — build + unit/UI tests στον Simulator σε κάθε push· παράγει `.xcarchive`. Για εγκατάσταση σε iPhone χρειάζεται **Apple Developer Program** (99 $/έτος) και upload σε TestFlight (fastlane). Πλήρως από Windows.
2. **Ενοικίαση cloud Mac** (π.χ. MacinCloud) — για debugging, SwiftUI previews, πρώτο signing.
3. **Mac mini / δανεικός Mac** — για Φάση 12 και πρακτικές δοκιμές.

Χωρίς λογαριασμό developer: δωρεάν Apple ID επιτρέπει εγκατάσταση από Xcode μόνο σε φυσικά συνδεδεμένο iPhone, με λήξη υπογραφής κάθε 7 ημέρες — ακατάλληλο για καθημερινή οικονομική χρήση.

### 6.3 Διαδικασία μεταφοράς σε Mac (Φάση 12 — περίληψη)

1. `git clone` → `brew install xcodegen` → `cd App && xcodegen generate`.
2. Άνοιγμα `MyFinance.xcodeproj` σε Xcode 26.x, επιλογή Team, Bundle ID.
3. `Product › Test` (όλα τα targets), μετά UI tests σε Simulator iPhone 15 Pro Max & 17 Pro Max.
4. Archive → TestFlight ή απευθείας εγκατάσταση σε συνδεδεμένο iPhone.
5. Έλεγχος στη συσκευή: Face ID, κλείδωμα, backup/restore, φωνή el-GR.

## 7. Ταυτοχρονισμός και απόδοση

- Swift 6 strict concurrency. `DatabasePool` (WAL), εγγραφές σειριακά (GRDB writer), αναγνώσεις παράλληλα.
- Ο υπολογισμός μηνιαίας αναφοράς γίνεται off-main σε `Task` με ακύρωση.
- Στόχος: 50.000 κινήσεις, 5.000 συναλλαγές χωρίς αισθητή καθυστέρηση (NFR-06).

## 8. Διαχείριση σφαλμάτων

- `DomainError` (validation, κανόνας, σύγκρουση) με ελληνικό μήνυμα για τον χρήστη και τεχνικό κωδικό.
- Σφάλματα triggers (`RAISE(ABORT, '...')`) μεταφράζονται σε `DomainError.integrityViolation(code)` — αν συμβούν, σημαίνει ότι το validation του DomainCore είχε κενό ⇒ log + test.
- Καμία `try!` / `fatalError` σε production paths εκτός από αδύνατες καταστάσεις τεκμηριωμένες.
- Τοπικό diagnostic log χωρίς ποσά/ονόματα, κρυπτογραφημένο, εξαγόμενο μόνο από τον χρήστη.

## 9. AI Assistant — αρχιτεκτονική

```
Είσοδος (κείμενο / φωνή el-GR on-device) ─▶ GreekNormalizer
   ─▶ IntentRouter: (1) Κανόνες/regex (πάντα διαθέσιμοι)
                    (2) Apple Foundation Models, ΜΟΝΟ αν διαθέσιμο & υποστηρίζει ελληνικά (runtime έλεγχος)
   ─▶ Intent + slots ─▶ Query (εκτέλεση) ή CommandDraft (προεπισκόπηση + επιβεβαίωση)
```

- Ο AI δεν παράγει ποσά: τα ποσά είτε δίνονται ρητά από τον χρήστη είτε υπολογίζονται από το DomainCore.
- Καμία κλήση σε cloud LLM (D-008). Η διαθεσιμότητα ελληνικών σε Apple Intelligence/SpeechAnalyzer **δεν θεωρείται δεδομένη** και ελέγχεται κατά την εκτέλεση· αν λείπει, μένει ο rule-based δρόμος και η πληκτρολόγηση.
