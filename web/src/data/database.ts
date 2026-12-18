// data/database — άνοιγμα της SQLite (WASM) στη μνήμη με το σχήμα v001 (D-021).
// Φάση 4: βάση μόνο στη μνήμη. Η κρυπτογραφημένη αποθήκευση (AES-256-GCM, θέσεις A/B σε OPFS)
// και το κρυπτογραφημένο αντίγραφο στο Supabase (D-026) υλοποιούνται στη Φάση 5.
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import schema from './schema-v001.sql?raw';

export type Sqlite3 = Awaited<ReturnType<typeof sqlite3InitModule>>;
export type Database = InstanceType<Sqlite3['oo1']['DB']>;

export const SCHEMA_VERSION = 1;

let modulePromise: Promise<Sqlite3> | null = null;
export const loadSqlite = (): Promise<Sqlite3> => (modulePromise ??= sqlite3InitModule());

/** Νέα βάση στη μνήμη με όλους τους πίνακες, triggers και views. Σφάλμα αν κάτι δεν ταιριάζει. */
export async function openFreshDatabase(): Promise<Database> {
  const sqlite3 = await loadSqlite();
  const db = new sqlite3.oo1.DB(':memory:', 'c');
  try {
    db.exec(schema);
    applyConnectionPragmas(db);
    db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
    verifyDatabase(db);
    return db;
  } catch (e) {
    db.close();
    throw e;
  }
}

/** Έλεγχοι ακεραιότητας μετά από κάθε άνοιγμα ή επαναφορά (SECURITY §6.2). */
export function verifyDatabase(db: Database): void {
  const fk = db.selectValue('PRAGMA foreign_keys');
  if (fk !== 1) throw new Error('Τα foreign keys δεν είναι ενεργά.');
  const integrity = db.selectValue('PRAGMA integrity_check');
  if (integrity !== 'ok') throw new Error(`Έλεγχος ακεραιότητας: ${String(integrity)}`);
  const fkErrors = db.selectArrays('PRAGMA foreign_key_check');
  if (fkErrors.length) throw new Error(`Παραβιάσεις foreign keys: ${fkErrors.length}`);
}

/** Ρυθμίσεις σύνδεσης που δεν αποθηκεύονται μέσα στο αρχείο της βάσης. */
function applyConnectionPragmas(db: Database): void {
  db.exec('PRAGMA foreign_keys = ON; PRAGMA secure_delete = ON; PRAGMA recursive_triggers = OFF;');
}

/** Ολόκληρη η βάση σε bytes (για κρυπτογράφηση και αποθήκευση). */
export async function exportDatabase(db: Database): Promise<Uint8Array> {
  const sqlite3 = await loadSqlite();
  return sqlite3.capi.sqlite3_js_db_export(db);
}

/** Άνοιγμα βάσης από bytes (μετά την αποκρυπτογράφηση), με έλεγχο έκδοσης και ακεραιότητας. */
export async function importDatabase(bytes: Uint8Array): Promise<Database> {
  const sqlite3 = await loadSqlite();
  const db = new sqlite3.oo1.DB(':memory:', 'c');
  try {
    const p = sqlite3.wasm.allocFromTypedArray(bytes);
    const { SQLITE_DESERIALIZE_FREEONCLOSE, SQLITE_DESERIALIZE_RESIZEABLE } = sqlite3.capi;
    db.checkRc(sqlite3.capi.sqlite3_deserialize(db.pointer!, 'main', p, bytes.length, bytes.length,
      SQLITE_DESERIALIZE_FREEONCLOSE | SQLITE_DESERIALIZE_RESIZEABLE));
    applyConnectionPragmas(db);
    const version = Number(db.selectValue('PRAGMA user_version'));
    if (version < 1 || version > SCHEMA_VERSION) throw new Error(`Άγνωστη έκδοση βάσης: ${version}.`);
    verifyDatabase(db);
    return db;
  } catch (e) {
    db.close();
    throw e;
  }
}

export function countObjects(db: Database): Record<string, number> {
  const rows = db.selectArrays("SELECT type, count(*) FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' GROUP BY type");
  return Object.fromEntries(rows.map(([t, n]) => [String(t), Number(n)]));
}
