# CHANGELOG — My Finance & TerraHomes

Μορφή: [Keep a Changelog](https://keepachangelog.com/). Εκδόσεις εγγράφων/σχήματος μέχρι το πρώτο build: `0.x`.

## [0.4.0] — 2026-12-18 — Φάση 4 (web): σκελετός εφαρμογής

### Προστέθηκαν
- `web/`: Vite + TypeScript (strict) + Preact, PWA (manifest, εικονίδια, service worker για offline).
- `web/src/core`: μεταφορά από Swift των MoneyKit, αμοιβών/μεριδίων/συνεργασιών, ΦΠΑ, εισπράξεων, προκαταβολών, τμηματικών. Ποσά μόνο ως bigint λεπτά.
- `web/test`: 36 tests (σενάρια Α, Γ, Ε, ΣΤ, Ζ, T-BL-07/08/16/17, ιδιότητες) + 860 διανύσματα του Swift πυρήνα: 0 διαφορές. Έλεγχος μετάλλαξης: σφάλμα 1 λεπτού στο μερίδιο γραφείου πιάνεται.
- `web/src/data`: SQLite WASM στη μνήμη με το σχήμα v001 (26 πίνακες, 25 indexes, 15 triggers, 4 views), έλεγχοι integrity/foreign keys.
- «Έλεγχος συστήματος» στην Αρχική: πυρήνας, βάση, OPFS, WebCrypto, μόνιμη αποθήκευση, passkey/Face ID στη συσκευή.
- `tools/web_schema.py`: παράγει το σχήμα της web εφαρμογής από το DATABASE_BLUEPRINT και ελέγχει απόκλιση.
- `Packages/FinanceCore/Sources/VectorGen`: παράγει τα διανύσματα ελέγχου.
- `.github/workflows/web.yml`: tests, έλεγχος σχήματος, έλεγχος float, build, δημοσίευση στο GitHub Pages.

### Εκκρεμεί
- Μεταφορά Deals / Submissions / MonthlyProduction στη Φάση 7 (σενάρια Β, Δ).
- Κρυπτογραφημένη αποθήκευση, Face ID, αντίγραφο Supabase στη Φάση 5. Μέχρι τότε η εφαρμογή δεν κρατά δεδομένα.

## [0.3.0] — 2026-12-18 — Αλλαγή πλατφόρμας σε web εφαρμογή

### Αποφασίστηκαν
- D-020: web εφαρμογή (PWA) στην αρχική οθόνη αντί για native Swift (επιλογή ιδιοκτήτη: δωρεάν και αξιόπιστη).
- D-026: αυτόματο κρυπτογραφημένο αντίγραφο στο Supabase του ιδιοκτήτη (επιλογή ιδιοκτήτη).
- D-021…D-025 (προτεινόμενες): SQLite WASM με κρυπτογραφημένο snapshot, passkey/Face ID + φράση ανάκτησης, βοηθός μόνο στη συσκευή, TypeScript/Vite/Preact/Vitest, δωρεάν φιλοξενία μόνο κώδικα.

### Προστέθηκαν
- `docs/WEB_PLATFORM.md`.
- Δείγμα οθονών εφαρμογής (πατήσιμο) για κατανόηση της δομής.

### Άλλαξαν
- ARCHITECTURE.md, SECURITY.md: σημείωση ότι υπερισχύει το WEB_PLATFORM.md.
- PROJECT_SPEC.md NFR-09: πυρήνας σε TypeScript.
- DECISIONS.md: D-002, D-005, D-008, D-009, D-010, D-015, D-019 αντικαταστάθηκαν· Q-10 δεν χρειάζεται.

## [0.2.1] — 2026-12-18 — Σελίδα δοκιμών για κινητό

### Προστέθηκαν
- `test-page/` (template.html → index.html): σελίδα δοκιμής υπολογισμών για κινητό (Αμοιβές, Προκαταβολή, ΦΠΑ, Τμηματικές, Έλεγχος). Οι υπολογισμοί είναι μεταφορά σε JS (BigInt, λεπτά) του FinanceCore και ελέγχονται απέναντι σε 860 διανύσματα που παρήγαγε ο Swift πυρήνας. Δεν είναι η εφαρμογή: χωρίς Face ID, χωρίς βάση.
- Ιδιωτική σελίδα artifact «TerraHomes δοκιμή υπολογισμών».

## [0.2.0] — 2026-12-18 — Φάση 4 (μέρος 1): οικονομικός πυρήνας

### Προστέθηκαν
- `Packages/FinanceCore` (SwiftPM, Swift 6): `MoneyKit` (Money σε λεπτά, BasisPoints, half-up, ελληνική μορφοποίηση, ανάγνωση ποσών) και `DomainCore` (συναλλαγές/πλευρές, ιστορικό ποσοστών, μερίδια & συνεργασίες, ΦΠΑ, εισπράξεις με ειδοποίηση υπερείσπραξης, προκαταβολές, τμηματικές, πινακάκια: matching & εφαρμογή δηλώσεων, μηνιαία παραγωγή).
- Tests (Swift Testing): σενάρια Α–Ζ, edge cases, ιδιότητες. 41/41 πέρασαν.
- `.github/workflows/core-tests.yml`: tests σε Linux, Windows, macOS + έλεγχος Float/Double + έλεγχος schema.

### Άλλαξαν
- BR-EX-06: **χωρίς** ειδοποίηση όταν η καθαρή αξία του EXTRA διαφέρει από την αμοιβή (οδηγία ιδιοκτήτη).
- DECISIONS: D-001…D-019 εγκεκριμένες.

### Δεν έχει γίνει ακόμη (επόμενα βήματα Φάσης 4)
- Persistence (GRDB + migration v001 με όλους τους triggers του F-03), XcodeGen `project.yml`, βασικό SwiftUI navigation.

## [0.1.1] — 2026-12-18 — Απαντήσεις ιδιοκτήτη

### Άλλαξαν
- Q-01: η αμοιβή πινακίου είναι **καθαρή** ⇒ BR-EX-06. Χωρίς ειδοποίηση όταν το EXTRA διαφέρει (οδηγία ιδιοκτήτη).
- Q-02: ποσοστό agent με **ημερομηνία κλεισίματος** ⇒ BR-RT-02 εγκρίθηκε.
- Q-04: ο ιδιοκτήτης είναι και agent· το μερίδιό του περνά στα προσωπικά μόνο με εσωτερική μεταφορά ⇒ νέο BR-CN-06, F-06 επιλύθηκε.
- Q-05: υπερείσπραξη **με ειδοποίηση** αντί για μπλοκάρισμα ⇒ BR-RC-03, σχόλιο trigger στο DATABASE_BLUEPRINT, T-BL-16.
- TEST_PLAN: νέα T-BL-27…29.

## [0.1.0] — 2026-12-18 — Φάσεις 1–2 (σχεδιασμός, προς έγκριση)

### Προστέθηκαν
- `docs/PROJECT_SPEC.md` — λειτουργικές (FR-*) και μη λειτουργικές (NFR-*) απαιτήσεις, εξισώσεις E1–E11.
- `docs/DATABASE_BLUEPRINT.md` — πλήρες DDL `v001_initial` (26 πίνακες, 25 indexes, 15 triggers, 4 views), ERD, κανόνες ιστορικού, migrations.
- `docs/ARCHITECTURE.md` — modules, ροές Command/Query, δομή φακέλων, Windows→Mac.
- `docs/BUSINESS_RULES.md` — κανόνες BR-* για χρήματα, Personal Finance, συναλλαγές, ποσοστά, συνεργασίες, πινακάκια, προκαταβολές, EXTRA, αναφορές.
- `docs/SECURITY.md` — μοντέλο απειλών, SQLCipher, Keychain, Face ID, PIN, backup/restore.
- `docs/TEST_PLAN.md` — σενάρια Α–Ζ, 26 edge cases, integration/security/property tests.
- `docs/DECISIONS.md` — D-001…D-019, ανοιχτά ερωτήματα Q-01…Q-10.
- `docs/PRE_IMPLEMENTATION_REVIEW.md` — έλεγχος Βήματος 4.
- `skills/` — έξι Skills (`SKILL.md`).
- `tools/extract_schema.py`, `tools/schema_smoke_test.py` — έλεγχος DDL σε SQLite.

### Ελέγχθηκαν
- Το DDL εκτελείται χωρίς σφάλμα σε SQLite 3.53· smoke tests σεναρίων Α, Γ, Ε, Ζ και αμεταβλητότητας πέρασαν.

### Δεν έχει γίνει ακόμη
- Κανένας κώδικας Swift. Καμία εφαρμογή migration σε πραγματική βάση.
