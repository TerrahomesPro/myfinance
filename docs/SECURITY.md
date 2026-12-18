# SECURITY — My Finance & TerraHomes

| Πεδίο | Τιμή |
|---|---|
| Έκδοση | 0.2 (Φάση 5 υλοποιήθηκε στη web εφαρμογή, 2026-12-19) |
| Σχετικά | DATABASE_BLUEPRINT.md §1, ARCHITECTURE.md |

> **Ενημέρωση 2026-12-18 (D-020):** Η εφαρμογή θα γίνει **web εφαρμογή (PWA)** στην αρχική οθόνη του iPhone, όχι native Swift. Όπου το παρόν έγγραφο αναφέρει Swift, SwiftUI, GRDB/SQLCipher, Keychain, Foundation Models, XcodeGen ή TestFlight, ισχύει το **WEB_PLATFORM.md**. Οι επιχειρησιακοί κανόνες, το σχήμα της βάσης και η ροή επιβεβαιώσεων δεν αλλάζουν.
>
> **Φάση 5 (2026-12-19), όπως υλοποιήθηκε:** WEB_PLATFORM.md §5 (DEK AES-256-GCM, τύλιγμα με passkey PRF και 12 λέξεις BIP-39/PBKDF2 600k, IndexedDB με ατομική εγγραφή, αυτόματο κλείδωμα 2΄), §6 (αρχείο αντιγράφου που ανοίγει μόνο με τις 12 λέξεις) και §6α (Supabase: μόνο κρυπτογραφημένα, RLS ανάγνωσης, εγγραφές μόνο με συναρτήσεις που ελέγχουν μέλος `mfth_member` και έκδοση). Κώδικας: `web/src/security/*`, `web/src/data/{localStore,remote,vault}.ts`. Η βάση SQLite δεν γράφει πλέον ίχνη SQL στην κονσόλα.

---

## 1. Μοντέλο απειλών

| # | Απειλή | Μέτρο |
|---|---|---|
| A1 | Κλεμμένο/χαμένο iPhone, κλειδωμένο | iOS Data Protection + SQLCipher· κλειδί στο Keychain `ThisDeviceOnly` |
| A2 | Ξεκλείδωτο iPhone σε τρίτο | Face ID στο άνοιγμα της εφαρμογής, auto-lock, privacy shield |
| A3 | Αντίγραφο αρχείων συσκευής (iTunes/Finder backup, forensic) | Η βάση είναι κρυπτογραφημένη με κλειδί που **δεν** περιλαμβάνεται σε backups (`ThisDeviceOnly`) |
| A4 | Διαρροή μέσω backup αρχείου της εφαρμογής | Backup κρυπτογραφημένο με συνθηματικό χρήστη (ισχυρό KDF) |
| A5 | Τρίτος βλέπει EXTRA ενώ η εφαρμογή είναι ανοιχτή | 4ψήφιο PIN με όριο προσπαθειών + αυτόματο ξανακλείδωμα |
| A6 | Αλλοίωση ιστορικού | Append-only triggers, audit hash chain, έλεγχος σε κάθε backup |
| A7 | Διαρροή μέσω δικτύου/τρίτων SDK | Μηδέν τρίτα SDK τηλεμετρίας, κανένα network call με δεδομένα |
| A8 | Διαρροή από πληκτρολόγιο/clipboard/screenshots | Secure fields για PIN/συνθηματικό, καθάρισμα clipboard μετά από επικόλληση πινακίου (επιλογή), privacy shield στο app switcher |

Εκτός πεδίου: jailbroken συσκευή με ενεργό malware, εξαναγκασμός του χρήστη.

## 2. Κρυπτογράφηση βάσης

- **SQLCipher 4.x**: AES-256-CBC ανά σελίδα, HMAC-SHA512, KDF παρακάμπτεται επειδή δίνουμε **raw key** 256-bit (`PRAGMA key = "x'…'"`).
- Το κλειδί παράγεται με `SecRandomCopyBytes` (32 bytes) στην πρώτη εκκίνηση.
- Αρχείο βάσης στο `Application Support/` με `FileProtectionType.complete` και `isExcludedFromBackup = true` (το iCloud/Finder backup δεν θα ήταν ούτως ή άλλως χρήσιμο χωρίς κλειδί· η επίσημη μέθοδος backup είναι η δική μας).
- `cipher_memory_security = ON`, `secure_delete = ON`.

## 3. Διαχείριση κλειδιών (Keychain)

| Στοιχείο | Ρύθμιση |
|---|---|
| Class | `kSecClassGenericPassword`, service `gr.terrahomes.myfinance.dbkey` |
| Accessibility | `kSecAttrAccessibleWhenUnlockedThisDeviceOnly` |
| Access control | `SecAccessControl` με `.userPresence` (Face ID **ή** κωδικός συσκευής) |
| Συγχρονισμός | `kSecAttrSynchronizable = false` (ποτέ iCloud Keychain) |

Γιατί `.userPresence` και όχι `.biometryCurrentSet`: αν ο χρήστης ξαναρυθμίσει Face ID, το `.biometryCurrentSet` **ακυρώνει το κλειδί ⇒ απώλεια όλων των δεδομένων**. Το `.userPresence` επιβιώνει, με fallback στον κωδικό συσκευής. (D-005)

**Συνέπεια**: νέο iPhone ή επαναφορά συσκευής ⇒ το κλειδί δεν μεταφέρεται ⇒ η μόνη μεταφορά είναι μέσω κρυπτογραφημένου backup της εφαρμογής. Η εφαρμογή υπενθυμίζει backup (π.χ. κάθε 7 ημέρες ή μετά από 50 νέες κινήσεις).

## 4. Ταυτοποίηση και κλείδωμα

- Άνοιγμα: `LAContext.evaluatePolicy(.deviceOwnerAuthentication)` με `localizedReason` στα ελληνικά. Επιτυχία ⇒ ανάκτηση κλειδιού από Keychain ⇒ άνοιγμα βάσης.
- `NSFaceIDUsageDescription`: «Χρησιμοποιείται για να ξεκλειδώνει με ασφάλεια τα οικονομικά σας δεδομένα.»
- Auto-lock: (α) μετάβαση σε background ⇒ κλείδωμα μετά από ρυθμιζόμενο χρόνο (προεπιλογή: άμεσα), (β) αδράνεια στο foreground (προεπιλογή 3 λεπτά). Το κλείδωμα **κλείνει τη σύνδεση της βάσης** και μηδενίζει το κλειδί από τη μνήμη (`Data.resetBytes`).
- Privacy shield: θολή επικάλυψη όταν `scenePhase == .inactive`.
- Elevated confirmation: νέο `evaluatePolicy` με `touchIDAuthenticationAllowableReuseDuration = 0`.

## 5. PIN για EXTRA

- 4 ψηφία, ορίζεται από τον χρήστη στην πρώτη χρήση του EXTRA (ποτέ hard-coded).
- Αποθήκευση **επαληθευτή**: `salt` (16 bytes τυχαία) + `PBKDF2-HMAC-SHA256(pin, salt, 600.000 iterations)` στο Keychain (`ThisDeviceOnly`). Ποτέ το PIN σε απλό κείμενο, logs ή βάση.
- Όριο προσπαθειών: 5 λάθος ⇒ κλείδωμα 5 λεπτά, κάθε επόμενο λάθος διπλασιάζει (έως 24 ώρες). Ο μετρητής ζει στο Keychain ώστε να μην μηδενίζεται με επανεκκίνηση.
- Ξεχασμένο PIN: επαναφορά μόνο μετά από ταυτοποίηση συσκευής (Face ID/κωδικός) — audit `pin.reset`.
- **Ειλικρινής περιορισμός**: Το 4ψήφιο PIN (10.000 συνδυασμοί) είναι **πύλη εμφάνισης στο UI**, όχι κρυπτογραφικό εμπόδιο. Τα δεδομένα EXTRA προστατεύονται κρυπτογραφικά από την κρυπτογράφηση της βάσης· το PIN προστατεύει από ματιές τρίτου όταν η εφαρμογή είναι ήδη ανοιχτή. Επιπλέον κρυπτογράφηση πεδίων με κλειδί από 4ψήφιο PIN θα έδινε ψευδή αίσθηση ασφάλειας (brute force σε δευτερόλεπτα). (D-006)

## 6. Κρυπτογραφημένα backup

### 6.1 Export
1. Ο χρήστης ορίζει **συνθηματικό backup** (≥ 10 χαρακτήρες, έλεγχος ισχύος). Δεν αποθηκεύεται πουθενά.
2. `backupKey = PBKDF2-HMAC-SHA256(passphrase, salt(32), 1.000.000 iterations)` → 256-bit.
3. Νέα κρυπτογραφημένη βάση: `ATTACH 'backup.db' AS b KEY "x'<backupKey>'"; SELECT sqlcipher_export('b'); DETACH b;`
4. Δημιουργία αρχείου `.mftbackup` (zip): `backup.db` + `manifest.json` {format_version, schema_version, created_at, kdf params, salt, row counts, SHA-256 του backup.db, έλεγχος audit chain}.
5. **Επαλήθευση πριν από την παράδοση**: άνοιγμα του backup με το παραγόμενο κλειδί, `cipher_integrity_check`, `integrity_check`, `foreign_key_check`, σύγκριση row counts. Μόνο τότε προσφέρεται για αποθήκευση (Files/AirDrop/USB μέσω `fileExporter`).
6. Εγγραφή στο `backup_log`.

### 6.2 Restore
1. Επιλογή αρχείου → συνθηματικό → παραγωγή κλειδιού → άνοιγμα **σε προσωρινό αρχείο**.
2. Έλεγχοι: integrity, foreign keys, schema version (παλαιότερη ⇒ τρέχουν migrations στο αντίγραφο), audit chain, ισοζύγια.
3. Προεπισκόπηση: ημερομηνία, πλήθη, σύνολα. **Elevated confirmation**.
4. Αυτόματο backup της τρέχουσας βάσης (`pre_restore`), μετά ατομική αντικατάσταση αρχείου (re-key με το κλειδί της συσκευής: `PRAGMA rekey`).
5. Αποτυχία σε οποιοδήποτε βήμα ⇒ η τρέχουσα βάση μένει ανέγγιχτη.

## 7. Ιδιωτικότητα

- Χωρίς analytics, crash reporters τρίτων, ads, trackers. Privacy Manifest (`PrivacyInfo.xcprivacy`): no tracking, no collected data.
- Δικτύωση: καμία κλήση με δεδομένα. (Πιθανή μόνη εξαίρεση στο μέλλον: λήψη on-device μοντέλων από το ίδιο το iOS.)
- Οι φωνητικές εντολές μόνο με `requiresOnDeviceRecognition = true`· αν δεν υποστηρίζεται on-device για el-GR, η φωνή απενεργοποιείται (όχι fallback σε server Apple) — D-009.
- Logs: κανένα ποσό, όνομα, κείμενο πινακίου. `os.Logger` με `privacy: .private` για ό,τι αναγνωριστικό.
- Pasteboard: ανάγνωση μόνο μετά από ρητή ενέργεια «Επικόλληση»· προαιρετικό καθάρισμα μετά.

## 8. Έλεγχοι ασφαλείας (QA)

Βλ. TEST_PLAN §6: tests για λάθος κλειδί, κατεστραμμένο αρχείο, backup με λάθος συνθηματικό, PIN lockout, auto-lock, απουσία network calls (URLProtocol interception σε tests), grep για `Float|Double` στο οικονομικό κώδικα.
