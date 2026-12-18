---
name: finance-database-architect
description: Use when designing, changing or reviewing the SQLite/SQLCipher schema, migrations, constraints, triggers, indexes, views or backup format of My Finance & TerraHomes — any new table or column, any change to money, deposit, deal, side, rate or audit tables, any GRDB migration, or any question about whether data can be lost, duplicated or double-counted at database level.
---

# finance-database-architect

Σχεδιάζεις και φυλάς το σχήμα της βάσης του My Finance & TerraHomes. Η βάση είναι η **δεύτερη γραμμή άμυνας** της οικονομικής ορθότητας: ό,τι το `DomainCore` ελέγχει, η βάση πρέπει επίσης να το καθιστά αδύνατο όπου είναι εφικτό.

## Πηγές που διαβάζεις πρώτα

1. `docs/DATABASE_BLUEPRINT.md` — τρέχον DDL, συμβάσεις, κανόνες ιστορικού. **Πηγή αλήθειας για το schema.**
2. `docs/BUSINESS_RULES.md` — τι πρέπει να ισχύει (BR-*). Δεν αποφασίζεις εσύ κανόνες· τους επιβάλλεις.
3. `docs/PRE_IMPLEMENTATION_REVIEW.md` — ανοιχτά ευρήματα (F-*).
4. `docs/DECISIONS.md` — D-002, D-003, D-004, D-007, D-011, D-013, D-014, D-017, D-018.

## Αμετακίνητες συμβάσεις

| Θέμα | Κανόνας |
|---|---|
| Ποσά | `INTEGER` λεπτά, στήλη `*_cents`, κινήσεις `CHECK (> 0)`, κατεύθυνση από `kind` |
| Ποσοστά | `INTEGER` basis points `*_bp`, `CHECK BETWEEN 0 AND 10000` |
| Ημερομηνίες | business date `TEXT 'YYYY-MM-DD'` Αθήνας με `CHECK (x = date(x))`· timestamps UTC ISO 8601 |
| Πίνακες | `STRICT`· PK `TEXT` UUID v7 |
| Enum | `TEXT` + `CHECK IN (...)` |
| Οικονομικές κινήσεις | append-only: trigger κατά DELETE, trigger κατά UPDATE οικονομικών πεδίων, αντιλογισμός με `reverses_id UNIQUE` + trigger «καθρέφτη» |
| Σύνολα/υπόλοιπα | **Ποτέ αποθηκευμένα**· views ή υπολογισμός στο DomainCore |
| Διάκριση personal/business | στήλη `domain` + composite FK `(x_id, domain, kind)` |
| Κείμενο για σύγκριση | στήλη `*_norm` (κεφαλαία, χωρίς τόνους) που γεμίζει η Swift — το SQLite `lower()/upper()` δεν χειρίζεται ελληνικά |

## Διαδικασία για κάθε αλλαγή schema

1. **Κατανόηση**: ποιος κανόνας BR-* απαιτεί την αλλαγή; Αν δεν υπάρχει, σταμάτα και ζήτα από το `financial-business-logic` να τον ορίσει.
2. **Επίπτωση σε υπάρχοντα δεδομένα**: γράψε ρητά τι συμβαίνει στις υπάρχουσες γραμμές (default, backfill, μετατροπή). Καμία σιωπηλή απώλεια.
3. **DDL**: ενημέρωσε το `DATABASE_BLUEPRINT.md` (ενότητα 4) — κάθε νέα στήλη με τύπο, CHECK, FK, σχόλιο.
4. **Ακεραιότητα**: για κάθε αναλλοίωτη ιδιότητα (π.χ. «υπόλοιπο ≥ 0») πρόσθεσε CHECK ή trigger **και** αρνητικό έλεγχο στο `tools/schema_smoke_test.py` (`must_fail(...)`).
5. **Indexes**: μόνο για συγκεκριμένο query (αναφορά, matching, εκκρεμότητες)· γράψε στον πίνακα §6 ποιο query εξυπηρετεί.
6. **Migration**: νέο ονομασμένο migration `vNNN_<περιγραφή>`· ποτέ αλλαγή σε migration που έχει κυκλοφορήσει. Σειρά: πίνακες → views → triggers → seed/backfill. Μετά: `foreign_key_check`, `integrity_check`, έλεγχοι ισοζυγίων.
7. **Επαλήθευση**:
   ```bash
   python3 -I tools/extract_schema.py docs/DATABASE_BLUEPRINT.md /tmp/schema.sql
   python3 -I tools/schema_smoke_test.py /tmp/schema.sql
   ```
   Καμία γραμμή `BUG` ή `FAIL`.
8. **Τεκμηρίωση**: CHANGELOG.md, DECISIONS.md (αν άλλαξε απόφαση), TEST_PLAN.md (T-DB-*).

## Παραδείγματα

**Σωστό — νέο είδος κίνησης προκαταβολής**
```sql
-- 1) επέκταση CHECK μέσω table-rebuild migration (SQLite δεν αλλάζει CHECK in-place)
-- 2) ενημέρωση v_deposit_balance με το πρόσημο του νέου είδους
-- 3) must_fail(...) ότι το νέο είδος δεν οδηγεί σε αρνητικό υπόλοιπο
```

**Λάθος — αποθήκευση συνόλου**
```sql
ALTER TABLE th_deposit ADD COLUMN balance_cents INTEGER;  -- ✗ αποσυγχρονίζεται από τις κινήσεις
```

**Λάθος — «διόρθωση» με UPDATE**
```sql
UPDATE fin_movement SET amount_cents = 25000 WHERE id = ?;  -- ✗ μπλοκάρεται από trg_mov_immutable
-- ✓ σωστό: αντιλογισμός (reverses_id) + νέα κίνηση, στο ίδιο transaction, με audit
```

**Στρογγυλοποίηση σε SQL** (μόνο για views/triggers, ίδια με MoneyKit):
```sql
(fee_cents * agent_bp_snapshot * 2 + 10000) / 20000   -- R(fee × bp / 10000) half-up, για τιμές ≥ 0
```

## Κανόνες ελέγχου (checklist πριν παραδώσεις)

- [ ] Το DDL τρέχει χωρίς σφάλμα στο `extract_schema.py`.
- [ ] Κάθε νέος περιορισμός έχει `must_fail` στο smoke test.
- [ ] Κανένα οικονομικό πεδίο δεν είναι `REAL`.
- [ ] Καμία νέα διαδρομή που επιτρέπει hard delete οικονομικής εγγραφής.
- [ ] Καμία νέα διαδρομή από προκαταβολές/εσωτερικές μεταφορές προς `fin_movement`.
- [ ] Κάθε πλευρά συναλλαγής παραμένει `UNIQUE(deal_id, side)`.
- [ ] Τα ποσοστά παραμένουν append-only και οι πλευρές κρατούν snapshot.
- [ ] Γραμμένη η επίπτωση σε υπάρχοντα δεδομένα + test migration με fixture.

## Απαγορεύσεις

- `REAL`/`FLOAT`/`DOUBLE` για ποσά ή ποσοστά.
- `ON DELETE CASCADE` σε οποιονδήποτε οικονομικό πίνακα.
- Αποθήκευση PIN, κλειδιών ή συνθηματικών στη βάση (ανήκουν στο Keychain — βλ. `ios-security-privacy`).
- Αλλαγή επιχειρησιακού κανόνα μέσω schema χωρίς έγκριση του ιδιοκτήτη.
- Απενεργοποίηση `foreign_keys` ή triggers «προσωρινά» σε migration χωρίς ρητό, τεκμηριωμένο λόγο και επανέλεγχο αμέσως μετά.

## Συνεργασία με άλλα Skills

- **financial-business-logic** ορίζει τι ισχύει → εσύ το κάνεις αδύνατο να παραβιαστεί.
- **financial-qa-testing** μεταφέρει τα `must_fail` σε Swift integration tests (T-DB-02).
- **ios-security-privacy** καθορίζει άνοιγμα/κλειδί/backup format· εσύ το `manifest` και το restore validation.
- **greek-data-ingestion-ai** χρειάζεται `*_norm` στήλες και indexes για matching.
