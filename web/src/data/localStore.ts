// data/localStore — τοπική αποθήκευση στη συσκευή (IndexedDB). Μόνο κρυπτογραφημένα δεδομένα.
// Κάθε αποθήκευση γράφει meta + snapshot στην ίδια συναλλαγή IndexedDB (ατομικά): ή γράφονται και τα δύο ή κανένα.
// Κρατούνται τα δύο τελευταία snapshots (D-021: θέσεις A/B).
import type { KdfParams, Sealed } from '../security/crypto';
import type { PasskeyInfo } from '../security/passkey';

export interface VaultMeta {
  v: 1;
  seq: number;                       // τοπική έκδοση
  schemaVersion: number;
  kdf: KdfParams;
  wrappedByPhrase: Sealed;
  passkey: (PasskeyInfo & { wrapped: Sealed }) | null;
  deviceId: string;
  remoteSeq: number | null;          // τελευταία έκδοση που επιβεβαίωσε το Supabase
  remoteSyncedLocalSeq: number | null; // ποια τοπική έκδοση ανέβηκε τελευταία
  lastBackupFileAt: string | null;
  updatedAt: string;
}
export interface StoredSnapshot { seq: number; iv: string; ct: Uint8Array; sha256: string; createdAt: string }

const DB_NAME = 'mfth';
const KEEP = 2;

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
}
function done(tx: IDBTransaction): Promise<void> {
  return new Promise((res, rej) => { tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error ?? new Error('abort')); });
}

let dbp: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  return (dbp ??= new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('meta');
      r.result.createObjectStore('snapshots', { keyPath: 'seq' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
}

export async function readMeta(): Promise<VaultMeta | null> {
  const db = await open();
  return (await req(db.transaction('meta').objectStore('meta').get('vault'))) ?? null;
}

export async function writeMeta(meta: VaultMeta): Promise<void> {
  const db = await open();
  const tx = db.transaction('meta', 'readwrite');
  tx.objectStore('meta').put(meta, 'vault');
  await done(tx);
}

/** Ατομική αποθήκευση νέου snapshot και meta. */
export async function commitSnapshot(meta: VaultMeta, snap: StoredSnapshot): Promise<void> {
  if (snap.seq !== meta.seq) throw new Error('Ασυμφωνία έκδοσης snapshot/meta.');
  const db = await open();
  const tx = db.transaction(['meta', 'snapshots'], 'readwrite');
  const store = tx.objectStore('snapshots');
  store.put(snap);
  tx.objectStore('meta').put(meta, 'vault');
  store.getAllKeys().onsuccess = (e) => {
    const keys = ((e.target as IDBRequest<IDBValidKey[]>).result as number[]).filter((k) => k !== snap.seq).sort((a, b) => b - a);
    for (const k of keys.slice(KEEP - 1)) store.delete(k);
  };
  await done(tx);
}

export async function latestSnapshot(): Promise<StoredSnapshot | null> {
  const db = await open();
  const all = (await req(db.transaction('snapshots').objectStore('snapshots').getAll())) as StoredSnapshot[];
  return all.sort((a, b) => b.seq - a.seq)[0] ?? null;
}

export async function listSnapshots(): Promise<StoredSnapshot[]> {
  const db = await open();
  return ((await req(db.transaction('snapshots').objectStore('snapshots').getAll())) as StoredSnapshot[]).sort((a, b) => b.seq - a.seq);
}

/** Μόνο για επαναφορά: αντικαθιστά ό,τι υπάρχει τοπικά, ατομικά. */
export async function replaceAll(meta: VaultMeta, snap: StoredSnapshot): Promise<void> {
  const db = await open();
  const tx = db.transaction(['meta', 'snapshots'], 'readwrite');
  tx.objectStore('snapshots').clear();
  tx.objectStore('snapshots').put(snap);
  tx.objectStore('meta').put(meta, 'vault');
  await done(tx);
}

export function resetConnectionForTests(): void { dbp = null; }
