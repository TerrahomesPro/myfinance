# DATABASE_BLUEPRINT — My Finance & TerraHomes

| Πεδίο | Τιμή |
|---|---|
| Έκδοση | 0.1 (Φάση 2 — προς έγκριση) |
| Schema version | `v001_initial` (δεν έχει εφαρμοστεί ακόμη) |
| Μηχανή | SQLite 3.4x μέσω **SQLCipher 4.x**, πρόσβαση με **GRDB.swift 7.x** |
| Σχετικά | BUSINESS_RULES.md (τι υπολογίζεται), SECURITY.md (κρυπτογράφηση), TEST_PLAN.md |

---

## 1. Επιλογή αποθήκευσης

### 1.1 Εξεταζόμενες λύσεις

| Λύση | Κρυπτογράφηση βάσης | Έλεγχος SQL/constraints | Ώριμη | Απόφαση |
|---|---|---|---|---|
| SwiftData / Core Data | **Όχι** δική της· μόνο iOS Data Protection σε επίπεδο αρχείου | Περιορισμένος (χωρίς CHECK, triggers) | Ναι | Απορρίπτεται |
| SQLite + iOS Data Protection μόνο | Μόνο όταν η συσκευή είναι κλειδωμένη | Πλήρης | Ναι | Ανεπαρκής ως μόνη |
| **SQLCipher + GRDB** | AES-256 σε κάθε σελίδα, HMAC-SHA512 ανά σελίδα | Πλήρης (CHECK, FK, triggers, views) | Ναι | **Επιλέγεται** |
| Realm | AES-256 | Χωρίς SQL constraints | Ναι | Απορρίπτεται (λιγότερος έλεγχος ακεραιότητας) |

Το GRDB 7.10+ υποστηρίζει SQLCipher μέσω Swift Package Manager ([ανακοίνωση GRDB v7.10](https://forums.swift.org/t/grdb-v7-10-0-android-linux-windows-and-sqlcipher-swiftpm/84754), [GRDB encryption guide](https://www.mintlify.com/groue/GRDB.swift/guides/encryption), [SQLCipher για Apple](https://www.zetetic.net/sqlcipher/sqlcipher-apple-integrators/)). Η ακριβής έκδοση και ο τρόπος σύνδεσης (trait/fork) **επαληθεύονται στη Φάση 5** πριν κλειδώσει το Package.swift. Δευτερεύον όφελος: το GRDB μεταγλωττίζεται και σε Windows/Linux, οπότε το data layer μπορεί να τεσταριστεί και εκτός Mac (χωρίς SQLCipher).

Διπλή προστασία: SQLCipher **και** `NSFileProtectionComplete` στο αρχείο (βλ. SECURITY.md).

### 1.2 Ρυθμίσεις σύνδεσης (κάθε άνοιγμα)

```sql
PRAGMA key = "x'<64 hex>'";          -- raw 256-bit key από Keychain, ποτέ passphrase
PRAGMA cipher_memory_security = ON;
PRAGMA foreign_keys = ON;            -- υποχρεωτικό, ελέγχεται μετά το άνοιγμα
PRAGMA journal_mode = WAL;
PRAGMA synchronous = FULL;           -- προτεραιότητα στην ανθεκτικότητα
PRAGMA secure_delete = ON;
PRAGMA recursive_triggers = OFF;
```
Μετά το άνοιγμα: `PRAGMA cipher_integrity_check` (σε εκκίνηση μετά από αναβάθμιση) και επιβεβαίωση `PRAGMA foreign_keys` = 1, αλλιώς η εφαρμογή αρνείται να συνεχίσει.

## 2. Συμβάσεις

| Θέμα | Κανόνας |
|---|---|
| Πίνακες | `STRICT` (αυστηροί τύποι). Prefix: `fin_` κοινό ledger, `th_` TerraHomes, χωρίς prefix για υποδομή. |
| Πρωτεύον κλειδί | `id TEXT` = UUID v7 lowercase (36 χαρακτήρες, χρονικά ταξινομήσιμο). Εξαίρεση: `audit_log.seq INTEGER`. |
| Ποσά | `INTEGER` σε **λεπτά** (`*_cents`). Κινήσεις πάντα `> 0`· η κατεύθυνση ορίζεται από `kind`. |
| Ποσοστά | `INTEGER` σε **basis points** (`*_bp`): 6000 = 60,00%, 2400 = 24,00%. |
| Επιχειρηματική ημερομηνία | `TEXT 'YYYY-MM-DD'` στην ώρα Ελλάδας· `CHECK (x = date(x))`. |
| Χρονοσφραγίδα | `TEXT` ISO 8601 UTC `YYYY-MM-DDTHH:MM:SS.sssZ` (`created_at`, `occurred_at`). Η μετατροπή σε Europe/Athens γίνεται μόνο στο UI/αναφορές. |
| Boolean | `INTEGER CHECK (x IN (0,1))`. |
| Enum | `TEXT` + `CHECK (x IN (...))`. |
| Διαγραφή | **Κανένα hard delete** σε οικονομικούς πίνακες (trigger `RAISE(ABORT)`). Μη οικονομικά master data → `archived_at`. |
| Διόρθωση | Αντιλογιστική εγγραφή με `reverses_id` (UNIQUE ⇒ το πολύ ένας αντιλογισμός ανά εγγραφή). |
| Τροποποίηση κινήσεων | Τα οικονομικά πεδία κινήσεων είναι **αμετάβλητα** (trigger). Επιτρέπεται μόνο αλλαγή `note`. |

## 3. ERD

```mermaid
erDiagram
    payment_method ||--o{ fin_movement : "τρόπος"
    fin_category ||--o{ fin_category : "υποκατηγορία"
    fin_category ||--o{ fin_plan_item : ""
    fin_category ||--o{ fin_movement : ""
    fin_category ||--o{ fin_recurrence : ""
    fin_recurrence ||--o{ fin_plan_item : "παράγει"
    fin_plan_item ||--o{ fin_movement : "τμηματικές"
    fin_movement ||--o| fin_movement : "αντιλογισμός"
    internal_transfer ||--o| internal_transfer : "αντιλογισμός"

    th_agent ||--o{ th_agent_rate : "ιστορικό ποσοστών"
    th_property ||--o{ th_deal : ""
    th_deal ||--|{ th_deal_side : "1-2 πλευρές"
    th_deal ||--o{ th_deal_party : ""
    th_party ||--o{ th_deal_party : ""
    th_agent ||--o{ th_deal_side : "εκπροσωπεί"
    th_agent_rate ||--o{ th_deal_side : "snapshot"
    th_deal_side ||--o| th_fee_extra : "EXTRA"
    th_deal_side ||--o{ th_collaboration : ""
    th_collaboration ||--o{ th_collab_payment : ""
    th_deal_side ||--o{ th_fee_receipt : "εισπράξεις"
    th_agent ||--o{ th_agent_payout : "πληρωμές"
    th_deal ||--o{ th_deposit : ""
    th_deposit ||--|{ th_deposit_movement : "κινήσεις"
    th_deposit_movement ||--o| th_fee_receipt : "συμψηφισμός 1:1"
    th_deal ||--o{ th_submission : "συνδεδεμένα πινακάκια"
    th_submission ||--|{ th_submission_claim : "δηλώσεις πλευρών"
    th_deal ||--o{ th_deal_event : "ιστορικό"
```

### 3.1 Περιγραφή σχέσεων

- **Συναλλαγή (`th_deal`) 1 → 1..2 πλευρές (`th_deal_side`)**. `UNIQUE(deal_id, side)` εγγυάται ότι κάθε πλευρά υπάρχει **μία** φορά. Η παραγωγή υπολογίζεται **μόνο** από εδώ ⇒ αδύνατη η διπλή καταμέτρηση από δύο πινακάκια.
- **Πινακάκι (`th_submission`) N → 0..1 συναλλαγή**. Το πινακάκι δεν παράγει ποτέ παραγωγή. Οι δηλώσεις του (`th_submission_claim`) εφαρμόζονται στις πλευρές μόνο μετά από επιβεβαίωση.
- **Agent 1 → N ποσοστά** με `effective_from`. Η πλευρά κρατά `agent_rate_id` + `agent_bp_snapshot`· αλλαγή ποσοστού δεν αγγίζει παλιές πλευρές.
- **Πλευρά 1 → N συνεργασίες** (μειώνουν μόνο το μερίδιο agent της πλευράς).
- **Πλευρά 1 → N εισπράξεις αμοιβής**. Ο συμψηφισμός προκαταβολής δημιουργεί ατομικά μία κίνηση προκαταβολής **και** μία είσπραξη, συνδεδεμένες 1:1 (`UNIQUE deposit_movement_id`) ⇒ αδύνατος ο διπλός συμψηφισμός.
- **Ledger `fin_*`** κοινό για personal και business, με στήλη `domain`. Composite foreign keys `(category_id, domain, kind)` και `(plan_item_id, domain, kind)` ⇒ **είναι αδύνατο σε επίπεδο βάσης** να μπει προσωπική κίνηση σε επαγγελματική κατηγορία ή επαγγελματική πληρωμή σε προσωπικό προγραμματισμένο έξοδο.
- **Εσωτερικές μεταφορές** σε δικό τους πίνακα, εκτός `fin_movement` ⇒ δεν μετρώνται ως έσοδα/έξοδα.
- **Προκαταβολές** σε δικούς τους πίνακες, εκτός ledger ⇒ δεν μετρώνται ποτέ ως έσοδο.

## 4. Πλήρες schema (DDL `v001_initial`)

> Το παρακάτω είναι το προτεινόμενο DDL. Θα μεταφερθεί αυτούσιο σε migration στη Φάση 4 και θα ελεγχθεί με tests (TEST_PLAN §4).

### 4.1 Υποδομή

```sql
CREATE TABLE app_meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
) STRICT;
-- keys: 'schema_version', 'db_created_at', 'next_deal_seq:<year>', 'auto_lock_seconds', 'pin_lockout_until'

CREATE TABLE payment_method (
  id          TEXT PRIMARY KEY,
  code        TEXT NOT NULL UNIQUE,            -- 'cash','bank','debit','credit','other','custom:<slug>'
  name_el     TEXT NOT NULL,
  is_system   INTEGER NOT NULL DEFAULT 0 CHECK (is_system IN (0,1)),
  sort_order  INTEGER NOT NULL DEFAULT 100,
  archived_at TEXT,
  created_at  TEXT NOT NULL
) STRICT;
-- seed: Μετρητά, Τράπεζα, Χρεωστική κάρτα, Πιστωτική κάρτα, Άλλο (is_system = 1, δεν αρχειοθετούνται)

CREATE TABLE audit_log (
  seq                INTEGER PRIMARY KEY AUTOINCREMENT,
  occurred_at        TEXT NOT NULL,
  actor              TEXT NOT NULL CHECK (actor IN ('owner','assistant','system','migration','restore')),
  action             TEXT NOT NULL,             -- π.χ. 'deposit.refund', 'agent_rate.create', 'deal.cancel'
  entity             TEXT NOT NULL,             -- όνομα πίνακα
  entity_id          TEXT NOT NULL,
  before_json        TEXT,
  after_json         TEXT,
  reason             TEXT,
  confirmation_level TEXT NOT NULL CHECK (confirmation_level IN ('none','standard','elevated')),
  is_sensitive       INTEGER NOT NULL DEFAULT 0 CHECK (is_sensitive IN (0,1)), -- EXTRA ⇒ εμφάνιση μόνο με PIN
  prev_hash          TEXT NOT NULL,             -- SHA-256 της προηγούμενης γραμμής ('GENESIS' για την 1η)
  row_hash           TEXT NOT NULL UNIQUE       -- SHA-256(prev_hash || canonical(row))
) STRICT;
CREATE INDEX ix_audit_entity ON audit_log(entity, entity_id);
CREATE INDEX ix_audit_time   ON audit_log(occurred_at);

CREATE TRIGGER trg_audit_no_update BEFORE UPDATE ON audit_log
BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;
CREATE TRIGGER trg_audit_no_delete BEFORE DELETE ON audit_log
BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;

CREATE TABLE backup_log (
  id             TEXT PRIMARY KEY,
  created_at     TEXT NOT NULL,
  kind           TEXT NOT NULL CHECK (kind IN ('export','restore','pre_migration')),
  file_name      TEXT NOT NULL,
  sha256         TEXT NOT NULL,
  schema_version TEXT NOT NULL,
  row_counts_json TEXT NOT NULL,
  verified       INTEGER NOT NULL CHECK (verified IN (0,1))
) STRICT;
```

### 4.2 Κοινό ledger (Personal + Office expenses)

```sql
CREATE TABLE fin_category (
  id          TEXT PRIMARY KEY,
  domain      TEXT NOT NULL CHECK (domain IN ('personal','business')),
  kind        TEXT NOT NULL CHECK (kind IN ('income','expense')),
  name        TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 60),
  name_norm   TEXT NOT NULL,                   -- κεφαλαία χωρίς τόνους (Swift, el_GR)· το SQLite lower() δεν χειρίζεται ελληνικά
  parent_id   TEXT REFERENCES fin_category(id) ON DELETE RESTRICT,
  sort_order  INTEGER NOT NULL DEFAULT 100,
  archived_at TEXT,
  created_at  TEXT NOT NULL,
  UNIQUE (id, domain, kind)                    -- στόχος των composite FKs
) STRICT;
CREATE UNIQUE INDEX ux_fin_category_name
  ON fin_category(domain, kind, name_norm) WHERE archived_at IS NULL;
-- Trigger: parent πρέπει να έχει ίδιο domain/kind· βάθος ≤ 2.
-- Trigger: DELETE επιτρέπεται μόνο αν δεν υπάρχει καμία αναφορά (αλλιώς RAISE ⇒ ο χρήστης αρχειοθετεί).

CREATE TABLE fin_recurrence (
  id            TEXT PRIMARY KEY,
  domain        TEXT NOT NULL CHECK (domain IN ('personal','business')),
  kind          TEXT NOT NULL CHECK (kind IN ('income','expense')),
  category_id   TEXT NOT NULL,
  title         TEXT NOT NULL,
  counterparty  TEXT,
  amount_cents  INTEGER NOT NULL CHECK (amount_cents > 0),
  freq          TEXT NOT NULL CHECK (freq IN ('monthly','bimonthly','quarterly','semiannual','yearly')),
  day_of_month  INTEGER NOT NULL CHECK (day_of_month BETWEEN 1 AND 31),   -- 31 ⇒ τελευταία ημέρα μήνα
  start_date    TEXT NOT NULL CHECK (start_date = date(start_date)),
  end_date      TEXT CHECK (end_date IS NULL OR (end_date = date(end_date) AND end_date >= start_date)),
  is_active     INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  created_at    TEXT NOT NULL,
  FOREIGN KEY (category_id, domain, kind) REFERENCES fin_category(id, domain, kind)
) STRICT;

CREATE TABLE fin_plan_item (                    -- ΠΡΟΓΡΑΜΜΑΤΙΣΜΕΝΟ (υποχρέωση/απαίτηση), όχι χρήμα
  id             TEXT PRIMARY KEY,
  domain         TEXT NOT NULL CHECK (domain IN ('personal','business')),
  kind           TEXT NOT NULL CHECK (kind IN ('income','expense')),
  category_id    TEXT NOT NULL,
  title          TEXT NOT NULL,
  counterparty   TEXT,
  amount_cents   INTEGER NOT NULL CHECK (amount_cents > 0),
  due_date       TEXT NOT NULL CHECK (due_date = date(due_date)),
  recurrence_id  TEXT REFERENCES fin_recurrence(id),
  status         TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','cancelled')),
  cancelled_at   TEXT,
  cancel_reason  TEXT,
  note           TEXT,
  created_at     TEXT NOT NULL,
  UNIQUE (id, domain, kind),
  UNIQUE (recurrence_id, due_date),            -- η επανάληψη δεν παράγει διπλότυπα
  FOREIGN KEY (category_id, domain, kind) REFERENCES fin_category(id, domain, kind),
  CHECK ((status = 'cancelled') = (cancelled_at IS NOT NULL AND cancel_reason IS NOT NULL))
) STRICT;
CREATE INDEX ix_plan_due ON fin_plan_item(domain, status, due_date);
-- Το «εξοφλημένο» ΔΕΝ αποθηκεύεται: προκύπτει από v_fin_plan_balance (remaining = 0).
-- Trigger: UPDATE amount_cents επιτρέπεται μόνο αν νέο ποσό ≥ ήδη καταβληθέν.
-- Trigger: ακύρωση επιτρέπεται μόνο αν καταβληθέν = 0 (αλλιώς πρώτα αντιλογισμοί).

CREATE TABLE fin_movement (                     -- ΠΡΑΓΜΑΤΙΚΗ κίνηση χρήματος
  id                TEXT PRIMARY KEY,
  domain            TEXT NOT NULL CHECK (domain IN ('personal','business')),
  kind              TEXT NOT NULL CHECK (kind IN ('income','expense')),
  category_id       TEXT NOT NULL,
  plan_item_id      TEXT,                       -- NULL ⇒ μη προγραμματισμένη κίνηση
  amount_cents      INTEGER NOT NULL CHECK (amount_cents > 0),
  occurred_on       TEXT NOT NULL CHECK (occurred_on = date(occurred_on)),
  payment_method_id TEXT NOT NULL REFERENCES payment_method(id),
  reverses_id       TEXT UNIQUE REFERENCES fin_movement(id),
  note              TEXT,
  created_at        TEXT NOT NULL,
  FOREIGN KEY (category_id, domain, kind)  REFERENCES fin_category(id, domain, kind),
  FOREIGN KEY (plan_item_id, domain, kind) REFERENCES fin_plan_item(id, domain, kind)
) STRICT;
CREATE INDEX ix_mov_domain_date ON fin_movement(domain, occurred_on);
CREATE INDEX ix_mov_plan        ON fin_movement(plan_item_id) WHERE plan_item_id IS NOT NULL;
CREATE INDEX ix_mov_category    ON fin_movement(category_id, occurred_on);

-- Αμεταβλητότητα / κανόνες
CREATE TRIGGER trg_mov_no_delete BEFORE DELETE ON fin_movement
BEGIN SELECT RAISE(ABORT, 'financial movements cannot be deleted; use reversal'); END;

CREATE TRIGGER trg_mov_immutable BEFORE UPDATE OF
  domain, kind, category_id, plan_item_id, amount_cents, occurred_on, payment_method_id, reverses_id
ON fin_movement
BEGIN SELECT RAISE(ABORT, 'financial fields are immutable; use reversal'); END;

CREATE TRIGGER trg_mov_reversal_shape BEFORE INSERT ON fin_movement
WHEN NEW.reverses_id IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'reversal must mirror original')
  WHERE NOT EXISTS (
    SELECT 1 FROM fin_movement o
    WHERE o.id = NEW.reverses_id AND o.reverses_id IS NULL
      AND o.amount_cents = NEW.amount_cents AND o.domain = NEW.domain
      AND o.kind = NEW.kind AND o.category_id = NEW.category_id
      AND o.plan_item_id IS NEW.plan_item_id);
END;

CREATE TRIGGER trg_mov_no_overpay BEFORE INSERT ON fin_movement
WHEN NEW.plan_item_id IS NOT NULL AND NEW.reverses_id IS NULL
BEGIN
  SELECT RAISE(ABORT, 'payment exceeds planned remaining')
  WHERE NEW.amount_cents > (
    SELECT p.amount_cents - IFNULL((
      SELECT SUM(CASE WHEN m.reverses_id IS NULL THEN m.amount_cents ELSE -m.amount_cents END)
      FROM fin_movement m WHERE m.plan_item_id = p.id), 0)
    FROM fin_plan_item p WHERE p.id = NEW.plan_item_id AND p.status = 'open');
  SELECT RAISE(ABORT, 'plan item is cancelled')
  WHERE (SELECT status FROM fin_plan_item WHERE id = NEW.plan_item_id) <> 'open';
END;

CREATE TABLE internal_transfer (                -- εισφορά/ανάληψη μεταξύ προσωπικού και γραφείου
  id                TEXT PRIMARY KEY,
  direction         TEXT NOT NULL CHECK (direction IN ('personal_to_business','business_to_personal')),
  amount_cents      INTEGER NOT NULL CHECK (amount_cents > 0),
  occurred_on       TEXT NOT NULL CHECK (occurred_on = date(occurred_on)),
  payment_method_id TEXT NOT NULL REFERENCES payment_method(id),
  purpose           TEXT NOT NULL CHECK (purpose IN ('contribution','owner_draw','agent_share_owner','other')),
  reverses_id       TEXT UNIQUE REFERENCES internal_transfer(id),
  note              TEXT,
  created_at        TEXT NOT NULL
) STRICT;
-- ίδια triggers no_delete / immutable / reversal_shape με fin_movement
```

### 4.3 TerraHomes — master data

```sql
CREATE TABLE th_agent (
  id            TEXT PRIMARY KEY,
  display_name  TEXT NOT NULL CHECK (length(trim(display_name)) > 0),
  name_norm     TEXT NOT NULL,                  -- κεφαλαία χωρίς τόνους, για matching Viber
  phone         TEXT,
  is_owner      INTEGER NOT NULL DEFAULT 0 CHECK (is_owner IN (0,1)),
  active_from   TEXT NOT NULL CHECK (active_from = date(active_from)),
  active_to     TEXT CHECK (active_to IS NULL OR active_to >= active_from),
  note          TEXT,
  created_at    TEXT NOT NULL
) STRICT;
CREATE UNIQUE INDEX ux_agent_name ON th_agent(name_norm) WHERE active_to IS NULL;
-- Trigger: no DELETE αν υπάρχει αναφορά (πρακτικά ποτέ)· απενεργοποίηση με active_to.

CREATE TABLE th_agent_rate (                     -- ΙΣΤΟΡΙΚΟ ΠΟΣΟΣΤΩΝ (append-only)
  id              TEXT PRIMARY KEY,
  agent_id        TEXT NOT NULL REFERENCES th_agent(id),
  deal_type       TEXT NOT NULL CHECK (deal_type IN ('sale','rental')),
  agent_bp        INTEGER NOT NULL CHECK (agent_bp BETWEEN 0 AND 10000),  -- γραφείο = 10000 − agent_bp
  effective_from  TEXT NOT NULL CHECK (effective_from = date(effective_from)),
  reason          TEXT,
  created_at      TEXT NOT NULL,
  UNIQUE (agent_id, deal_type, effective_from)
) STRICT;
CREATE TRIGGER trg_rate_no_update BEFORE UPDATE ON th_agent_rate
BEGIN SELECT RAISE(ABORT, 'rates are append-only; add a new effective_from'); END;
CREATE TRIGGER trg_rate_no_delete BEFORE DELETE ON th_agent_rate
WHEN EXISTS (SELECT 1 FROM th_deal_side WHERE agent_rate_id = OLD.id)
BEGIN SELECT RAISE(ABORT, 'rate is referenced by deals'); END;
-- Ισχύον ποσοστό για ημερομηνία d: MAX(effective_from) ≤ d. Καθόλου ⇒ η πλευρά δεν μπορεί να γίνει 'agreed'.

CREATE TABLE th_party (                          -- πελάτες
  id          TEXT PRIMARY KEY,
  full_name   TEXT NOT NULL,
  name_norm   TEXT NOT NULL,
  phone       TEXT,
  note        TEXT,
  archived_at TEXT,
  created_at  TEXT NOT NULL
) STRICT;
CREATE INDEX ix_party_norm ON th_party(name_norm);

CREATE TABLE th_property (
  id           TEXT PRIMARY KEY,
  code         TEXT,                             -- κωδικός ακινήτου (όπως στα πινακάκια)
  code_norm    TEXT,
  address      TEXT,
  address_norm TEXT,
  area         TEXT,
  note         TEXT,
  created_at   TEXT NOT NULL
) STRICT;
CREATE UNIQUE INDEX ux_property_code ON th_property(code_norm) WHERE code_norm IS NOT NULL;
CREATE INDEX ix_property_addr ON th_property(address_norm);
```

### 4.4 TerraHomes — συναλλαγές και πλευρές

```sql
CREATE TABLE th_deal (
  id                    TEXT PRIMARY KEY,
  code                  TEXT NOT NULL UNIQUE,    -- 'TH-2026-0042'
  deal_type             TEXT NOT NULL CHECK (deal_type IN ('sale','rental')),
  property_id           TEXT REFERENCES th_property(id),
  property_code_snap    TEXT,
  address_snap          TEXT,
  closing_date          TEXT NOT NULL CHECK (closing_date = date(closing_date)),   -- μήνας ΠΑΡΑΓΩΓΗΣ
  contract_date         TEXT CHECK (contract_date IS NULL OR contract_date = date(contract_date)), -- μήνας ΟΡΙΣΤΙΚΟΠΟΙΗΣΗΣ
  price_cents           INTEGER CHECK (price_cents IS NULL OR price_cents > 0),  -- τίμημα ή μηνιαίο μίσθωμα
  status                TEXT NOT NULL DEFAULT 'draft'
                        CHECK (status IN ('draft','active','finalized','cancelled')),
  cancelled_at          TEXT,
  cancel_reason         TEXT,
  duplicate_of_deal_id  TEXT REFERENCES th_deal(id),
  note                  TEXT,
  created_at            TEXT NOT NULL,
  CHECK (status <> 'finalized' OR contract_date IS NOT NULL),
  CHECK ((status = 'cancelled') = (cancelled_at IS NOT NULL AND cancel_reason IS NOT NULL)),
  CHECK (duplicate_of_deal_id IS NULL OR status = 'cancelled'),
  CHECK (contract_date IS NULL OR contract_date >= closing_date)
) STRICT;
CREATE INDEX ix_deal_closing  ON th_deal(closing_date, status);
CREATE INDEX ix_deal_contract ON th_deal(contract_date, status) WHERE contract_date IS NOT NULL;
CREATE INDEX ix_deal_property ON th_deal(property_id, closing_date);
CREATE TRIGGER trg_deal_no_delete BEFORE DELETE ON th_deal
BEGIN SELECT RAISE(ABORT, 'deals cannot be deleted; cancel instead'); END;
-- Trigger: μεταβάσεις status μόνο draft→active→finalized, {draft,active}→cancelled,
--          finalized→active (επαναφορά, elevated confirmation, μέσω service). cancelled είναι τελικό.

CREATE TABLE th_deal_event (                    -- ιστορικό καταστάσεων συναλλαγής
  id          TEXT PRIMARY KEY,
  deal_id     TEXT NOT NULL REFERENCES th_deal(id),
  event       TEXT NOT NULL,                    -- 'created','activated','finalized','reopened','cancelled','side_changed','submission_linked'
  from_status TEXT,
  to_status   TEXT,
  reason      TEXT,
  occurred_at TEXT NOT NULL
) STRICT;
CREATE INDEX ix_deal_event ON th_deal_event(deal_id, occurred_at);

CREATE TABLE th_deal_party (
  deal_id  TEXT NOT NULL REFERENCES th_deal(id),
  party_id TEXT NOT NULL REFERENCES th_party(id),
  role     TEXT NOT NULL CHECK (role IN ('buyer','seller','tenant','landlord')),
  PRIMARY KEY (deal_id, party_id, role)
) STRICT;
-- Trigger: role συμβατός με deal_type (sale ⇒ buyer/seller, rental ⇒ tenant/landlord).

CREATE TABLE th_deal_side (
  id                 TEXT PRIMARY KEY,
  deal_id            TEXT NOT NULL REFERENCES th_deal(id),
  side               TEXT NOT NULL CHECK (side IN ('buyer','seller','tenant','landlord')),
  representation     TEXT NOT NULL DEFAULT 'unknown'
                     CHECK (representation IN ('agent','external','none','unknown')),
  agent_id           TEXT REFERENCES th_agent(id),
  external_office    TEXT,
  fee_status         TEXT NOT NULL DEFAULT 'unknown' CHECK (fee_status IN ('unknown','agreed','none')),
  fee_cents          INTEGER CHECK (fee_cents IS NULL OR fee_cents > 0),
  agent_rate_id      TEXT REFERENCES th_agent_rate(id),
  agent_bp_snapshot  INTEGER CHECK (agent_bp_snapshot IS NULL OR agent_bp_snapshot BETWEEN 0 AND 10000),
  source_submission_id TEXT REFERENCES th_submission(id),
  created_at         TEXT NOT NULL,
  updated_at         TEXT NOT NULL,
  UNIQUE (deal_id, side),                                    -- ΜΙΑ πλευρά ανά συναλλαγή
  CHECK ((representation = 'agent') = (agent_id IS NOT NULL)),
  CHECK ((representation = 'external') = (external_office IS NOT NULL)),
  CHECK ((fee_status = 'agreed') = (fee_cents IS NOT NULL)),
  CHECK (fee_status <> 'agreed' OR representation = 'agent'),   -- αμοιβή γραφείου μόνο με agent του γραφείου
  CHECK ((fee_status = 'agreed') = (agent_rate_id IS NOT NULL AND agent_bp_snapshot IS NOT NULL))
) STRICT;
CREATE INDEX ix_side_agent ON th_deal_side(agent_id, deal_id);
CREATE TRIGGER trg_side_no_delete BEFORE DELETE ON th_deal_side
BEGIN SELECT RAISE(ABORT, 'deal sides cannot be deleted'); END;
-- Trigger: side συμβατό με deal_type.
-- Trigger: agent_bp_snapshot = th_agent_rate.agent_bp του agent_rate_id, και rate.agent_id = agent_id,
--          και rate.deal_type = deal.deal_type.
-- Trigger: fee_cents ≥ καθαρές εισπράξεις της πλευράς· fee_cents·bp ⇒ agentGross ≥ Σ ενεργών συνεργασιών.
-- Trigger: καμία αλλαγή οικονομικών πεδίων όταν deal.status IN ('finalized','cancelled').
```

### 4.5 EXTRA, συνεργασίες, εισπράξεις, πληρωμές agents

```sql
CREATE TABLE th_fee_extra (                     -- προστατευμένο με PIN στο UI
  side_id       TEXT PRIMARY KEY REFERENCES th_deal_side(id),
  input_mode    TEXT NOT NULL CHECK (input_mode IN ('net','total')),
  net_cents     INTEGER NOT NULL CHECK (net_cents >= 0),
  vat_bp        INTEGER NOT NULL DEFAULT 2400 CHECK (vat_bp BETWEEN 0 AND 10000),
  vat_cents     INTEGER NOT NULL CHECK (vat_cents >= 0),
  total_cents   INTEGER NOT NULL CHECK (total_cents >= 0),
  invoice_no    TEXT,
  invoice_date  TEXT CHECK (invoice_date IS NULL OR invoice_date = date(invoice_date)),
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,
  CHECK (net_cents + vat_cents = total_cents)
) STRICT;
-- Η εφαρμογή επιβεβαιώνει ότι το ζεύγος (net,vat) προκύπτει από E5 ή E6 του BUSINESS_RULES·
-- αλλαγές γράφονται στο audit_log με is_sensitive = 1.

CREATE TABLE th_collaboration (
  id            TEXT PRIMARY KEY,
  side_id       TEXT NOT NULL REFERENCES th_deal_side(id),
  partner_name  TEXT NOT NULL,
  agreed_cents  INTEGER NOT NULL CHECK (agreed_cents > 0),
  status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','cancelled')),
  cancelled_at  TEXT,
  note          TEXT,
  created_at    TEXT NOT NULL
) STRICT;
CREATE INDEX ix_collab_side ON th_collaboration(side_id);
CREATE TRIGGER trg_collab_cap BEFORE INSERT ON th_collaboration
BEGIN
  SELECT RAISE(ABORT, 'collaboration exceeds agent share of side')
  WHERE NEW.agreed_cents + IFNULL((SELECT SUM(agreed_cents) FROM th_collaboration
                                   WHERE side_id = NEW.side_id AND status = 'active'),0)
        > (SELECT (s.fee_cents * s.agent_bp_snapshot * 2 + 10000) / 20000   -- R(fee×bp/10000) half-up
           FROM th_deal_side s WHERE s.id = NEW.side_id AND s.fee_status = 'agreed');
  SELECT RAISE(ABORT, 'side has no agreed fee')
  WHERE (SELECT fee_status FROM th_deal_side WHERE id = NEW.side_id) <> 'agreed';
END;

CREATE TABLE th_collab_payment (                -- πραγματική πληρωμή προς εξωτερικό συνεργάτη
  id                TEXT PRIMARY KEY,
  collaboration_id  TEXT NOT NULL REFERENCES th_collaboration(id),
  amount_cents      INTEGER NOT NULL CHECK (amount_cents > 0),
  paid_on           TEXT NOT NULL CHECK (paid_on = date(paid_on)),
  payment_method_id TEXT NOT NULL REFERENCES payment_method(id),
  reverses_id       TEXT UNIQUE REFERENCES th_collab_payment(id),
  note              TEXT,
  created_at        TEXT NOT NULL
) STRICT;

CREATE TABLE th_fee_receipt (                   -- ΠΡΑΓΜΑΤΙΚΗ είσπραξη αμοιβής
  id                   TEXT PRIMARY KEY,
  side_id              TEXT NOT NULL REFERENCES th_deal_side(id),
  amount_cents         INTEGER NOT NULL CHECK (amount_cents > 0),
  received_on          TEXT NOT NULL CHECK (received_on = date(received_on)),
  source               TEXT NOT NULL CHECK (source IN ('direct','deposit_offset')),
  payment_method_id    TEXT REFERENCES payment_method(id),
  deposit_movement_id  TEXT UNIQUE REFERENCES th_deposit_movement(id),   -- 1:1 ⇒ όχι διπλός συμψηφισμός
  reverses_id          TEXT UNIQUE REFERENCES th_fee_receipt(id),
  note                 TEXT,
  created_at           TEXT NOT NULL,
  CHECK ((source = 'deposit_offset') = (deposit_movement_id IS NOT NULL)),
  CHECK ((source = 'direct') = (payment_method_id IS NOT NULL))
) STRICT;
CREATE INDEX ix_receipt_side ON th_fee_receipt(side_id);
CREATE INDEX ix_receipt_date ON th_fee_receipt(received_on);
-- Triggers: no_delete, immutable, reversal_shape, και
--   ΧΩΡΙΣ όριο Σ εισπράξεων ≤ fee_cents: η υπερείσπραξη επιτρέπεται με ειδοποίηση (BR-RC-03, Q-05).
--   Trigger: θα απορρίπτει payout όταν th_agent.is_owner = 1 (BR-CN-06).

CREATE TABLE th_agent_payout (                  -- ΠΡΑΓΜΑΤΙΚΗ πληρωμή προς agent
  id                TEXT PRIMARY KEY,
  agent_id          TEXT NOT NULL REFERENCES th_agent(id),
  side_id           TEXT REFERENCES th_deal_side(id),   -- NULL ⇒ γενική εκκαθάριση/προκαταβολή agent
  amount_cents      INTEGER NOT NULL CHECK (amount_cents > 0),
  paid_on           TEXT NOT NULL CHECK (paid_on = date(paid_on)),
  payment_method_id TEXT NOT NULL REFERENCES payment_method(id),
  reverses_id       TEXT UNIQUE REFERENCES th_agent_payout(id),
  note              TEXT,
  created_at        TEXT NOT NULL
) STRICT;
CREATE INDEX ix_payout_agent ON th_agent_payout(agent_id, paid_on);
-- Trigger: αν side_id NOT NULL ⇒ side.agent_id = agent_id.
```

### 4.6 Προκαταβολές

```sql
CREATE TABLE th_deposit (
  id                 TEXT PRIMARY KEY,
  deal_id            TEXT NOT NULL REFERENCES th_deal(id),
  depositor_party_id TEXT REFERENCES th_party(id),
  depositor_side     TEXT NOT NULL CHECK (depositor_side IN ('buyer','tenant')),
  agreed_cents       INTEGER CHECK (agreed_cents IS NULL OR agreed_cents > 0),
  status             TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  closed_at          TEXT,
  note               TEXT,
  created_at         TEXT NOT NULL,
  CHECK ((status = 'closed') = (closed_at IS NOT NULL))
) STRICT;
CREATE INDEX ix_deposit_deal ON th_deposit(deal_id);
-- Trigger: κλείσιμο μόνο όταν διαθέσιμο υπόλοιπο = 0.

CREATE TABLE th_deposit_movement (
  id                     TEXT PRIMARY KEY,
  deposit_id             TEXT NOT NULL REFERENCES th_deposit(id),
  kind                   TEXT NOT NULL CHECK (kind IN (
                           'receipt',             -- παραλαβή (+)
                           'offset_to_fee',       -- συμψηφισμός με αμοιβή αγοραστή/μισθωτή (−)
                           'refund_for_seller',   -- επιστροφή στον αγοραστή για επίσημη καταβολή στον πωλητή (−)
                           'refund_cancellation'  -- επιστροφή λόγω ακύρωσης (−)
                         )),
  amount_cents           INTEGER NOT NULL CHECK (amount_cents > 0),
  occurred_on            TEXT NOT NULL CHECK (occurred_on = date(occurred_on)),
  channel                TEXT NOT NULL CHECK (channel IN ('cash','bank','internal')),   -- internal = συμψηφισμός
  delivered_by_type      TEXT CHECK (delivered_by_type IN ('agent','client')),
  delivered_by_agent_id  TEXT REFERENCES th_agent(id),
  delivered_by_party_id  TEXT REFERENCES th_party(id),
  received_by_agent_id   TEXT REFERENCES th_agent(id),
  custody_location       TEXT,                  -- φυσική φύλαξη (π.χ. 'Χρηματοκιβώτιο γραφείου')
  target_side_id         TEXT REFERENCES th_deal_side(id),
  reverses_id            TEXT UNIQUE REFERENCES th_deposit_movement(id),
  note                   TEXT,
  created_at             TEXT NOT NULL,
  CHECK (kind <> 'receipt' OR reverses_id IS NOT NULL OR delivered_by_type IS NOT NULL),
  CHECK (delivered_by_type <> 'agent'  OR delivered_by_agent_id IS NOT NULL),
  CHECK (delivered_by_type <> 'client' OR delivered_by_party_id IS NOT NULL OR note IS NOT NULL),
  CHECK (NOT (kind = 'receipt' AND channel = 'cash') OR custody_location IS NOT NULL), -- μετρητά ⇒ φύλαξη στο γραφείο
  CHECK ((kind = 'offset_to_fee') = (target_side_id IS NOT NULL)),
  CHECK ((kind = 'offset_to_fee') = (channel = 'internal'))
) STRICT;
CREATE INDEX ix_depmov_deposit ON th_deposit_movement(deposit_id, occurred_on);

CREATE TRIGGER trg_depmov_no_delete BEFORE DELETE ON th_deposit_movement
BEGIN SELECT RAISE(ABORT, 'deposit history cannot be deleted'); END;
CREATE TRIGGER trg_depmov_immutable BEFORE UPDATE OF
  deposit_id, kind, amount_cents, occurred_on, channel, target_side_id, reverses_id
ON th_deposit_movement
BEGIN SELECT RAISE(ABORT, 'deposit movements are immutable; use reversal'); END;

CREATE TRIGGER trg_depmov_balance BEFORE INSERT ON th_deposit_movement
WHEN NEW.kind <> 'receipt' AND NEW.reverses_id IS NULL
BEGIN
  SELECT RAISE(ABORT, 'amount exceeds available deposit balance')
  WHERE NEW.amount_cents > (SELECT available_cents FROM v_deposit_balance WHERE deposit_id = NEW.deposit_id);
  SELECT RAISE(ABORT, 'deposit is closed')
  WHERE (SELECT status FROM th_deposit WHERE id = NEW.deposit_id) = 'closed';
END;
CREATE TRIGGER trg_depmov_reversal BEFORE INSERT ON th_deposit_movement
WHEN NEW.reverses_id IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'reversal must mirror original')
  WHERE NOT EXISTS (SELECT 1 FROM th_deposit_movement o
                    WHERE o.id = NEW.reverses_id AND o.reverses_id IS NULL
                      AND o.deposit_id = NEW.deposit_id AND o.kind = NEW.kind
                      AND o.amount_cents = NEW.amount_cents
                      AND o.target_side_id IS NEW.target_side_id);
  SELECT RAISE(ABORT, 'receipt reversal would make deposit balance negative')
  WHERE NEW.kind = 'receipt'
    AND NEW.amount_cents > (SELECT available_cents FROM v_deposit_balance WHERE deposit_id = NEW.deposit_id);
END;
-- Trigger: refund_cancellation μόνο αν th_deal.status = 'cancelled'.
-- Trigger: offset_to_fee ⇒ target_side ανήκει στην ίδια συναλλαγή, side = depositor_side,
--          fee_status = 'agreed', amount ≤ ανεξόφλητη αμοιβή πλευράς.
-- Η service εισάγει στο ΙΔΙΟ transaction και την th_fee_receipt(source='deposit_offset').
```

### 4.7 Πινακάκια Viber

```sql
CREATE TABLE th_submission (
  id                     TEXT PRIMARY KEY,
  raw_text               TEXT NOT NULL,
  raw_sha256             TEXT NOT NULL,          -- εντοπισμός ίδιας επικόλλησης (προειδοποίηση)
  received_on            TEXT NOT NULL CHECK (received_on = date(received_on)),
  submitted_by_agent_id  TEXT REFERENCES th_agent(id),
  parser_version         TEXT NOT NULL,
  parsed_json            TEXT NOT NULL,          -- πλήρες αποτέλεσμα parser + confidence ανά πεδίο
  match_report_json      TEXT,                   -- υποψήφιες συναλλαγές με βαθμολογία τη στιγμή της απόφασης
  status                 TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','linked','rejected')),
  deal_id                TEXT REFERENCES th_deal(id),
  decision               TEXT CHECK (decision IN ('linked_existing','created_new')),
  decided_at             TEXT,
  reject_reason          TEXT,
  created_at             TEXT NOT NULL,
  CHECK ((status = 'linked') = (deal_id IS NOT NULL AND decision IS NOT NULL AND decided_at IS NOT NULL)),
  CHECK ((status = 'rejected') = (reject_reason IS NOT NULL))
) STRICT;
CREATE INDEX ix_sub_status ON th_submission(status, received_on);
CREATE INDEX ix_sub_hash   ON th_submission(raw_sha256);
CREATE INDEX ix_sub_deal   ON th_submission(deal_id);

CREATE TABLE th_submission_claim (               -- τι δηλώνει το πινακάκι ανά πλευρά
  id              TEXT PRIMARY KEY,
  submission_id   TEXT NOT NULL REFERENCES th_submission(id),
  side            TEXT NOT NULL CHECK (side IN ('buyer','seller','tenant','landlord')),
  agent_id        TEXT REFERENCES th_agent(id),
  agent_name_raw  TEXT,
  fee_cents       INTEGER CHECK (fee_cents IS NULL OR fee_cents > 0),
  outcome         TEXT NOT NULL DEFAULT 'pending'
                  CHECK (outcome IN ('pending','applied','matched_existing','conflict_kept_existing',
                                     'conflict_replaced','ignored')),
  UNIQUE (submission_id, side)
) STRICT;
```

## 5. Views (υπολογιζόμενες τιμές — ποτέ αποθηκευμένα σύνολα)

```sql
CREATE VIEW v_fin_movement_signed AS
SELECT m.*, CASE WHEN m.reverses_id IS NULL THEN m.amount_cents ELSE -m.amount_cents END AS signed_cents
FROM fin_movement m;

CREATE VIEW v_fin_plan_balance AS
SELECT p.id AS plan_item_id, p.domain, p.kind, p.amount_cents,
       IFNULL(SUM(s.signed_cents),0)                  AS settled_cents,
       p.amount_cents - IFNULL(SUM(s.signed_cents),0) AS remaining_cents
FROM fin_plan_item p LEFT JOIN v_fin_movement_signed s ON s.plan_item_id = p.id
GROUP BY p.id;

CREATE VIEW v_deposit_balance AS
SELECT d.id AS deposit_id,
  IFNULL(SUM(CASE WHEN m.kind='receipt' AND m.reverses_id IS NULL THEN  m.amount_cents
                  WHEN m.kind='receipt'                          THEN -m.amount_cents
                  WHEN m.reverses_id IS NULL                     THEN -m.amount_cents
                  ELSE m.amount_cents END),0) AS available_cents
FROM th_deposit d LEFT JOIN th_deposit_movement m ON m.deposit_id = d.id
GROUP BY d.id;

CREATE VIEW v_side_economics AS                  -- ΜΟΝΟ για αναφορές/έλεγχο· η πηγή αλήθειας είναι το DomainCore
SELECT s.id AS side_id, s.deal_id, s.side, s.agent_id, s.fee_status, s.fee_cents, s.agent_bp_snapshot,
  (s.fee_cents * s.agent_bp_snapshot * 2 + 10000) / 20000                      AS agent_gross_cents,
  s.fee_cents - (s.fee_cents * s.agent_bp_snapshot * 2 + 10000) / 20000        AS office_cents,
  IFNULL((SELECT SUM(agreed_cents) FROM th_collaboration c
          WHERE c.side_id = s.id AND c.status='active'),0)                    AS collab_cents,
  IFNULL((SELECT SUM(CASE WHEN r.reverses_id IS NULL THEN r.amount_cents ELSE -r.amount_cents END)
          FROM th_fee_receipt r WHERE r.side_id = s.id),0)                    AS received_cents
FROM th_deal_side s;
```

Η στρογγυλοποίηση στο SQL `(a·b·2 + 10000) / 20000` ισοδυναμεί με half-up για μη αρνητικούς ακέραιους. Test (TEST_PLAN T-DB-09) επιβεβαιώνει ότι view και `MoneyKit` δίνουν **ίδιο** αποτέλεσμα σε 100.000 τυχαίες τιμές.

## 6. Indexes — σύνοψη

| Index | Σκοπός |
|---|---|
| `ix_mov_domain_date`, `ix_mov_category` | Μηνιαίες/ετήσιες αναφορές ledger |
| `ix_mov_plan` (partial) | Υπόλοιπα τμηματικών |
| `ix_plan_due` | Εκκρεμότητες / ληξιπρόθεσμα |
| `ix_deal_closing`, `ix_deal_contract` | Μήνας παραγωγής / οριστικοποίησης |
| `ix_side_agent` | Παραγωγή ανά agent |
| `ix_receipt_date`, `ix_receipt_side` | Εισπράξεις μήνα, ανεξόφλητα |
| `ux_property_code`, `ix_property_addr`, `ix_party_norm`, `ix_deal_property` | Matching πινακίων |
| `ix_sub_hash`, `ix_sub_status` | Διπλή επικόλληση, εκκρεμή πινακάκια |
| `ix_audit_entity`, `ix_audit_time` | Ιστορικό ανά οντότητα |

## 7. Κανόνες διατήρησης ιστορικού

1. **Οικονομικές κινήσεις** (`fin_movement`, `internal_transfer`, `th_fee_receipt`, `th_agent_payout`, `th_collab_payment`, `th_deposit_movement`): append-only· διόρθωση μόνο με αντιλογισμό· τα δύο σκέλη μένουν για πάντα.
2. **Ποσοστά**: append-only με `effective_from`· snapshot στην πλευρά.
3. **Συναλλαγές**: ποτέ διαγραφή· ακύρωση με λόγο· διπλότυπη ⇒ `cancelled` + `duplicate_of_deal_id`, και τα πινακάκια μεταφέρονται με audit.
4. **Πλευρές**: τα πεδία αλλάζουν μόνο σε `draft/active` συναλλαγή· κάθε αλλαγή γράφει `audit_log` (before/after) και `th_deal_event`.
5. **Πινακάκια**: το αρχικό κείμενο διατηρείται αυτούσιο για πάντα (απόδειξη προέλευσης).
6. **Audit log**: append-only με hash chain· η επαλήθευση της αλυσίδας τρέχει σε κάθε backup.
7. **Master data** (κατηγορίες, τρόποι πληρωμής, agents, πελάτες): αρχειοθέτηση αντί διαγραφής όταν υπάρχουν αναφορές.

## 8. Migrations

- `GRDB.DatabaseMigrator`, ονομασμένα migrations `v001_initial`, `v002_...`· **ποτέ** τροποποίηση migration που έχει κυκλοφορήσει.
- Πριν από κάθε migration: αυτόματο κρυπτογραφημένο backup (`backup_log.kind = 'pre_migration'`).
- Κάθε migration σε transaction· μετά: `PRAGMA foreign_key_check`, `PRAGMA integrity_check`, έλεγχος ισοζυγίων (Σ προκαταβολών ≥ 0, plan remaining ≥ 0). Αποτυχία ⇒ rollback και η εφαρμογή ανοίγει σε κατάσταση «μόνο ανάγνωση/επαναφορά».
- Αλλαγές τύπου στήλης σε SQLite γίνονται με το μοτίβο create-new/copy/drop/rename μέσα στο migration, με tests πριν/μετά.
- Κάθε migration έχει test που φορτώνει fixture προηγούμενης έκδοσης και επαληθεύει ότι τα σύνολα παραμένουν ίδια.

## 9. Seed δεδομένα (v001)

- `payment_method`: cash, bank, debit, credit, other.
- `fin_category` personal: ενδεικτικές (Μισθός/Αμοιβές, Ενοίκιο, Λογαριασμοί, Καύσιμα, Σούπερ μάρκετ, Υγεία, Ασφάλειες, Δάνεια, Λοιπά) — ο χρήστης τις αλλάζει.
- `fin_category` business: Ενοίκιο γραφείου, Λογαριασμοί, Διαφήμιση/Portals, Λογιστής, Αναλώσιμα, Μισθοδοσία, Λοιπά.
- Κανένας agent, ποσοστό ή συναλλαγή — εισάγονται από τον χρήστη.
