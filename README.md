# My Finance & TerraHomes

Native εφαρμογή iOS (Swift/SwiftUI) για προσωπικά οικονομικά και τη διαχείριση του μεσιτικού γραφείου TerraHomes. Τοπική, κρυπτογραφημένη (SQLCipher), με Face ID.

**Κατάσταση (2026-12-18): Η πλατφόρμα άλλαξε σε web εφαρμογή στην αρχική οθόνη του iPhone (D-020, βλ. `docs/WEB_PLATFORM.md`). Ο ελεγμένος Swift πυρήνας (`Packages/FinanceCore`, 41/41 tests) μένει ως αναφορά για τη μεταφορά σε TypeScript. Δεν υπάρχει ακόμη εγκαταστάσιμη εφαρμογή.**

## Περιεχόμενα

| Φάκελος/αρχείο | Τι είναι |
|---|---|
| `docs/PROJECT_SPEC.md` | Απαιτήσεις (FR/NFR), εξισώσεις, ανοιχτά σημεία |
| `docs/DATABASE_BLUEPRINT.md` | Πλήρες schema, ERD, constraints, triggers, migrations |
| `docs/ARCHITECTURE.md` | Modules, ροές, φάκελοι, Windows → Mac |
| `docs/BUSINESS_RULES.md` | Οικονομικοί κανόνες BR-* με παραδείγματα |
| `docs/SECURITY.md` | Κρυπτογράφηση, κλειδιά, Face ID, PIN, backup |
| `docs/TEST_PLAN.md` | Σενάρια Α–Ζ, edge cases, αποτελέσματα |
| `docs/DECISIONS.md` | Αποφάσεις D-* και ερωτήματα Q-* |
| `docs/CHANGELOG.md` | Ιστορικό αλλαγών |
| `docs/PRE_IMPLEMENTATION_REVIEW.md` | Έλεγχος πριν τον κώδικα (Βήμα 4) |
| `skills/*/SKILL.md` | Έξι εξειδικευμένα Skills |
| `tools/` | Έλεγχος του schema σε SQLite (Python 3) |
| `Packages/FinanceCore/` | Οικονομικός πυρήνας σε Swift (MoneyKit, DomainCore) + tests |

## Έλεγχος schema (Windows/Mac/Linux, Python 3)

```bash
python3 -I tools/extract_schema.py docs/DATABASE_BLUEPRINT.md schema.sql
python3 -I tools/schema_smoke_test.py schema.sql
```

## Tests οικονομικού πυρήνα (Windows/Mac/Linux, Swift 6.2+)

```bash
cd Packages/FinanceCore
swift test
```
Σε Windows: εγκατάσταση Swift από swift.org (Windows installer), μετά τα ίδια.

## Web εφαρμογή (`web/`)

Σε Windows χρειάζεται μόνο Node.js 22 (nodejs.org).

```
cd web
npm ci
npm test            # 36 tests του πυρήνα και του σχήματος
npm run dev         # τοπική προβολή στο http://localhost:5173/myfinance/
npm run build       # στατικά αρχεία στο web/dist
```

Κάθε push στο `main` δημοσιεύει αυτόματα την εφαρμογή στο GitHub Pages (`.github/workflows/web.yml`).
Αν αλλάξει το DATABASE_BLUEPRINT: `python3 -I tools/web_schema.py docs/DATABASE_BLUEPRINT.md web/src/data/schema-v001.sql`.

