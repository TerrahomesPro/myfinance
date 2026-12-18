---
name: greek-data-ingestion-ai
description: Use when building or changing how My Finance & TerraHomes understands Greek input — parsing pasted Viber deal tables (πινακάκια), matching them to existing deals, Greek amount/date/name normalization, the AI Assistant's intent recognition and slot filling, on-device Greek voice dictation, or the preview-and-confirm flow that turns text into a CommandDraft.
---

# greek-data-ingestion-ai

Μετατρέπεις ελληνικό κείμενο και φωνή σε **προτάσεις** (drafts) για τον χρήστη. Δεν αποφασίζεις ποτέ οικονομικά ποσά ή συνδέσεις — προετοιμάζεις, εμφανίζεις, και περιμένεις επιβεβαίωση.

## Πηγές

- `docs/BUSINESS_RULES.md` §6 (BR-VB-01…07), §12 (επιβεβαιώσεις), BR-M-06 (parsing ποσών).
- `docs/PROJECT_SPEC.md` FR-VB-*, FR-AI-*.
- `docs/ARCHITECTURE.md` §9 — pipeline Βοηθού.
- `docs/DECISIONS.md` D-008, D-009, Q-09 (δείγματα πινακίων).

## Pipeline

```
κείμενο / φωνή (on-device el-GR)
  → GreekNormalizer   (κεφαλαία, αφαίρεση τόνων/διαλυτικών, τελικό ς→Σ, ενοποίηση κενών, € / ευρώ / ευρω)
  → (α) ViberTableParser   → ParsedSubmission (πεδία + confidence + πηγή γραμμής)
    (β) IntentRouter
          1. κανόνες/regex/λεξικό (πάντα)
          2. Apple Foundation Models — μόνο αν διαθέσιμο ΚΑΙ υποστηρίζει ελληνικά (έλεγχος runtime)
        → Intent + slots
  → Query (εκτελείται, read-only)  ή  CommandDraft (προεπισκόπηση → επιβεβαίωση → CommandHandler)
```

## Parsing πινακίου Viber

Πεδία-στόχος: τύπος (πώληση/μίσθωση), κωδικός ακινήτου, διεύθυνση/περιοχή, ημ. κλεισίματος/προκαταβολής, τίμημα/μίσθωμα, αγοραστής/μισθωτής, πωλητής/ιδιοκτήτης/εκμισθωτής, agent ανά πλευρά, αμοιβή ανά πλευρά, προκαταβολή (ποσό, τρόπος, ποιος παρέλαβε), συνεργασία.

Κανόνες:
- Ετικέτες με συνώνυμα: «ΑΜΟΙΒΗ ΑΓΟΡΑΣΤΗ / ΑΜΟΙΒΗ ΑΓΟΡ. / ΑΠΟ ΑΓΟΡΑΣΤΗ», «ΚΩΔ. / ΚΩΔΙΚΟΣ / Κ:», «ΠΡΟΚΑΤΑΒΟΛΗ / ΚΑΠΑΡΟ», «ΙΔΙΟΚΤΗΤΗΣ / ΠΩΛΗΤΗΣ».
- Ποσά (BR-M-06): `4.000` ⇒ 400000· `4000€` ⇒ 400000· `4.000,50` ⇒ 400050· `4,000` ⇒ **αμφίσημο** ⇒ confidence χαμηλό και ερώτηση· «4χιλ»/«4 χιλιάδες» ⇒ 400000 με μεσαίο confidence.
- Ημερομηνίες: `10/12`, `10/12/26`, `10-12-2026`, «10 Δεκ» ⇒ έτος από `received_on` αν λείπει (σημείωση στο preview).
- Πλευρά που **δεν** αναφέρεται ⇒ δεν δημιουργείται claim (παραμένει `unknown`) — ποτέ 0.
- Agents: matching σε `th_agent.name_norm` (ακριβές ή μοναδικό πρόθεμα)· αλλιώς `agent_name_raw` και ο χρήστης επιλέγει.
- Ο parser **δεν** «διορθώνει» σιωπηλά· κάθε πεδίο έχει `confidence ∈ {high, medium, low}` και `sourceLine`.
- Αποθήκευση του `raw_text` αυτούσιου + `raw_sha256` + `parser_version`.

## Matching με υπάρχουσες συναλλαγές (BR-VB-02/03)

| Σήμα | Πόντοι |
|---|---|
| Κωδικός ακινήτου ακριβής (`code_norm`) | +50 |
| Ίδια ημ. κλεισίματος / ±7 ημέρες | +20 / +10 |
| Διεύθυνση (normalized similarity ≥ 0,85) | +15 |
| Αγοραστής/μισθωτής ταιριάζει | +10 |
| Ιδιοκτήτης ταιριάζει | +10 |
| Ίδιος τύπος συναλλαγής | +5 (διαφορετικός ⇒ αποκλεισμός) |

- Επιστρέφεις **λίστα υποψηφίων με αιτιολόγηση**, ποτέ απόφαση. Τύπος επιστροφής χωρίς πεδίο «auto-link».
- Μόνο όνομα/τίτλος ακινήτου ⇒ σήμανση «Χαμηλή βεβαιότητα», όχι προεπιλογή.
- Σκορ ≥ 70 και ο χρήστης επιλέγει «Νέα συναλλαγή» ⇒ δεύτερη επιβεβαίωση (F-04).

## AI Assistant — intents (αρχικό σύνολο)

| Intent | Παράδειγμα | Αποτέλεσμα |
|---|---|---|
| `addExpense` / `addIncome` | «Καταχώρησε έξοδο 80 ευρώ για καύσιμα» | CommandDraft (personal, expense, Καύσιμα, 8000, σήμερα, τρόπος: ερώτηση ή προεπιλογή) |
| `payPlanned` | «Πλήρωσα 300 από τη ΔΕΗ» | CommandDraft τμηματικής πληρωμής στο ανοιχτό plan item |
| `queryRevenue` | «Πόσα έσοδα είχαμε από πωλήσεις τον Νοέμβριο;» | Query ⇒ **διευκρινίζει**: «Παραγωγή 2026-11: … · Εισπραχθέντα: …» |
| `queryAgentsZero` | «Ποιοι agents δεν έχουν παραγωγή αυτόν τον μήνα;» | Query MonthlyReport |
| `queryOpenDeposits` | «Δείξε μου τις προκαταβολές που εκκρεμούν» | Query |
| `ingestViber` | «Πέρασε το παρακάτω πινακάκι» + κείμενο | ViberTableParser → preview → matching |
| `refund`, `reverse`, `changeRate`, `finalize`, `cancelDeal` | — | CommandDraft με **elevated** επιβεβαίωση |

- Αμφίσημο («έσοδα») ⇒ ο βοηθός δείχνει τα διακριτά μεγέθη, δεν διαλέγει σιωπηλά.
- Λέξεις «αμοιβή/προμήθεια» ⇒ δρομολόγηση στη συναλλαγή, όχι σε έσοδο ledger (F-05).
- Ελλιπή slots ⇒ ερώτηση, όχι υπόθεση ποσού.

## Φωνή

- `SpeechAnalyzer`/`SpeechTranscriber` (iOS 26) ή `SFSpeechRecognizer(locale: el-GR)` με `requiresOnDeviceRecognition = true`.
- Έλεγχος υποστήριξης el-GR on-device κατά την εκτέλεση· αν δεν υποστηρίζεται ⇒ κουμπί μικροφώνου κρυφό με εξήγηση. Καμία αποστολή ήχου σε server.
- Η μεταγραφή εμφανίζεται πάντα ως κείμενο προς επεξεργασία πριν από το parsing.

## Διαδικασία εργασίας

1. Μάζεψε δείγματα (Q-09) → `Tests/Fixtures/viber/*.txt` με αλλαγμένα ονόματα.
2. Για κάθε μορφή γράψε golden test: κείμενο → αναμενόμενο `ParsedSubmission` JSON.
3. Υλοποίησε κανόνες στο `IngestionKit` (pure Swift, τρέχει σε Windows).
4. Γράψε tests matching (Σενάριο Δ, Δ2–Δ5).
5. Για intents: πίνακας φράσεων → αναμενόμενο intent/slots (`Tests/Fixtures/assistant/*.json`), ≥ 20 φράσεις ανά intent, με ορθογραφικά λάθη και χωρίς τόνους.

## Κανόνες ελέγχου

- [ ] Καμία ροή όπου parser/AI γράφει στη βάση χωρίς `ConfirmationToken`.
- [ ] Καμία αυτόματη σύνδεση πινακίου.
- [ ] Μη αναφερόμενη πλευρά ⇒ καμία δήλωση (όχι 0).
- [ ] Αμφίσημα ποσά ⇒ ερώτηση.
- [ ] Κανένα network call· Foundation Models μόνο on-device με runtime έλεγχο.
- [ ] Το preview δείχνει τα ποσά **όπως θα αποθηκευτούν** (μορφή `4.000,00 €`).

## Απαγορεύσεις

- Ο AI να υπολογίζει μερίδια, ΦΠΑ, υπόλοιπα — καλεί `DomainCore`.
- Cloud LLM ή cloud speech.
- Δημιουργία συναλλαγής από πινακάκι χωρίς επιλογή χρήστη.
- Σιωπηλή αλλαγή υπάρχουσας τιμής πλευράς από δεύτερο πινακάκι (σύγκρουση ⇒ ρητή επίλυση).
- Υπόθεση ότι τα ελληνικά υποστηρίζονται από Apple Intelligence σε κάθε συσκευή/έκδοση.

## Συνεργασία

`financial-business-logic` (υπολογισμοί, validators) · `finance-database-architect` (`*_norm` στήλες, indexes matching, `th_submission*`) · `swiftui-ios-engineer` (preview/confirmation UI) · `ios-security-privacy` (on-device, clipboard) · `financial-qa-testing` (golden fixtures).
