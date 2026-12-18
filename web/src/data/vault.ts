// data/vault — η «αποθήκη»: ξεκλείδωμα, αποθήκευση, κλείδωμα, συγχρονισμός και αρχείο αντιγράφου (Φάση 5).
// Κανόνες (WEB_PLATFORM §5–§6α, SECURITY):
//  • Το κλειδί δεδομένων (DEK) ζει μόνο στη μνήμη όσο η εφαρμογή είναι ξεκλείδωτη.
//  • Στη συσκευή και στο Supabase γράφονται ΜΟΝΟ κρυπτογραφημένα δεδομένα.
//  • Ποτέ αυτόματη αντικατάσταση δεδομένων: σύγκρουση με άλλη συσκευή ⇒ ερώτηση στον χρήστη.
import { exportDatabase, importDatabase, openFreshDatabase, SCHEMA_VERSION, type Database } from './database';
import * as store from './localStore';
import type { StoredSnapshot, VaultMeta } from './localStore';
import { RemoteConflict, type RemoteApi } from './remote';
import {
  CryptoFailure, decryptSnapshot, encryptSnapshot, fromB64, generateDek, kekFromPhrase, kekFromPrf, newKdfParams,
  PBKDF2_ITERATIONS, toB64, unwrapDek, wrapDek, type KdfParams, type Sealed,
} from '../security/crypto';
import { isValidPhrase, normalizePhrase } from '../security/phrase';
import { evaluatePasskey, registerPasskey, type PasskeyInfo } from '../security/passkey';

export type VaultStatus = 'empty' | 'locked' | 'unlocked';

export type SyncState =
  | { kind: 'off' }                                   // δεν έχει γίνει σύνδεση στο Supabase
  | { kind: 'synced'; at: string; remoteSeq: number }
  | { kind: 'pending' }                               // υπάρχουν αλλαγές που δεν ανέβηκαν (π.χ. χωρίς δίκτυο)
  | { kind: 'conflict'; remoteSeq: number }           // άλλη συσκευή ανέβασε νεότερο αντίγραφο
  | { kind: 'remote-exists' }                         // νέα τοπική αποθήκη ενώ υπάρχει ήδη αντίγραφο στο Supabase
  | { kind: 'error'; message: string };

export interface PasskeyOps {
  register(): Promise<{ info: PasskeyInfo; prf: Uint8Array }>;
  evaluate(info: PasskeyInfo): Promise<Uint8Array>;
}

export interface VaultDeps {
  remote: RemoteApi | null;
  kdfIterations?: number;
  passkey?: PasskeyOps;
  now?: () => string;
}

/** Αρχείο αντιγράφου .mfth: ανοίγει ΜΟΝΟ με τις 12 λέξεις. */
export interface BackupFile {
  format: 'mfth-backup'; v: 1; createdAt: string; schemaVersion: number;
  kdf: KdfParams; wrappedByPhrase: Sealed;
  snapshot: { seq: number; iv: string; ct: string; sha256: string };
}

export class VaultError extends Error {
  constructor(message: string) { super(message); this.name = 'VaultError'; }
}

const randomId = () => toB64(globalThis.crypto.getRandomValues(new Uint8Array(12)));

export class Vault {
  private dek: CryptoKey | null = null;
  private _db: Database | null = null;
  private meta: VaultMeta | null = null;
  private _sync: SyncState = { kind: 'off' };
  private readonly remote: RemoteApi | null;
  private readonly kdfIterations: number;
  private readonly pk: PasskeyOps;
  private readonly now: () => string;
  private busy: Promise<unknown> = Promise.resolve();
  private listeners = new Set<() => void>();

  constructor(deps: VaultDeps) {
    this.remote = deps.remote;
    this.kdfIterations = deps.kdfIterations ?? PBKDF2_ITERATIONS;
    this.pk = deps.passkey ?? { register: registerPasskey, evaluate: evaluatePasskey };
    this.now = deps.now ?? (() => new Date().toISOString());
  }

  // ---- κατάσταση ----
  get status(): VaultStatus { return !this.meta ? 'empty' : this.dek ? 'unlocked' : 'locked'; }
  get db(): Database {
    if (!this._db) throw new VaultError('Η εφαρμογή είναι κλειδωμένη.');
    return this._db;
  }
  get sync(): SyncState { return this._sync; }
  get hasPasskey(): boolean { return !!this.meta?.passkey; }
  get localSeq(): number { return this.meta?.seq ?? 0; }
  get lastBackupFileAt(): string | null { return this.meta?.lastBackupFileAt ?? null; }
  subscribe(fn: () => void): () => void { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  private emit() { for (const fn of this.listeners) fn(); }

  /** Σειριοποίηση: δύο αποθηκεύσεις δεν τρέχουν ποτέ ταυτόχρονα. */
  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.busy.then(fn, fn);
    this.busy = run.catch(() => undefined);
    return run;
  }

  async init(): Promise<VaultStatus> {
    this.meta = await store.readMeta();
    if (this.meta && this.remote && (await this.remote.signedInEmail())) {
      this._sync = this.meta.remoteSyncedLocalSeq === this.meta.seq && this.meta.remoteSeq !== null
        ? { kind: 'synced', at: this.meta.updatedAt, remoteSeq: this.meta.remoteSeq } : { kind: 'pending' };
    }
    this.emit();
    return this.status;
  }

  // ---- δημιουργία ----
  /** Νέα κενή αποθήκη, κλειδωμένη με τις 12 λέξεις. Αποτυγχάνει αν υπάρχει ήδη τοπική αποθήκη. */
  create(phrase: string): Promise<void> {
    return this.serial(async () => {
      if (await store.readMeta()) throw new VaultError('Υπάρχει ήδη αποθήκη σε αυτή τη συσκευή.');
      if (!isValidPhrase(phrase)) throw new VaultError('Οι 12 λέξεις δεν είναι έγκυρες.');
      const dek = await generateDek();
      const kdf = newKdfParams(this.kdfIterations);
      const wrappedByPhrase = await wrapDek(dek, await kekFromPhrase(normalizePhrase(phrase), kdf));
      const db = await openFreshDatabase();
      const meta: VaultMeta = {
        v: 1, seq: 1, schemaVersion: SCHEMA_VERSION, kdf, wrappedByPhrase, passkey: null, deviceId: randomId(),
        remoteSeq: null, remoteSyncedLocalSeq: null, lastBackupFileAt: null, updatedAt: this.now(),
      };
      const snap = await encryptSnapshot(await exportDatabase(db), dek);
      await store.commitSnapshot(meta, { seq: 1, ...snap, createdAt: meta.updatedAt });
      this.dek = dek; this._db = db; this.meta = meta;
      this.emit();
    });
  }

  // ---- ξεκλείδωμα ----
  async unlockWithPhrase(phrase: string): Promise<void> {
    const meta = this.requireMeta();
    const dek = await unwrapDek(meta.wrappedByPhrase, await kekFromPhrase(normalizePhrase(phrase), meta.kdf));
    await this.openWith(dek);
  }

  async unlockWithPasskey(): Promise<void> {
    const meta = this.requireMeta();
    if (!meta.passkey) throw new VaultError('Το Face ID δεν έχει ενεργοποιηθεί.');
    const prf = await this.pk.evaluate(meta.passkey);
    const dek = await unwrapDek(meta.passkey.wrapped, await kekFromPrf(prf));
    prf.fill(0);
    await this.openWith(dek);
  }

  private async openWith(dek: CryptoKey): Promise<void> {
    const snap = await store.latestSnapshot();
    if (!snap) throw new VaultError('Δεν βρέθηκαν δεδομένα στη συσκευή.');
    const db = await importDatabase(await decryptSnapshot(snap, dek));
    this._db?.close();
    this.dek = dek; this._db = db;
    this.emit();
  }

  lock(): void {
    this._db?.close();
    this._db = null;
    this.dek = null;
    this.emit();
  }

  // ---- Face ID ----
  enablePasskey(): Promise<void> {
    return this.serial(async () => {
      const dek = this.requireDek();
      const { info, prf } = await this.pk.register();
      const wrapped = await wrapDek(dek, await kekFromPrf(prf));
      prf.fill(0);
      const meta = { ...this.requireMeta(), passkey: { ...info, wrapped }, updatedAt: this.now() };
      await store.writeMeta(meta);
      this.meta = meta;
      if (this.remote && (await this.remote.signedInEmail()) && meta.remoteSeq !== null) {
        await this.remote.setPasskey(meta.passkey).catch(() => undefined);
      }
      this.emit();
    });
  }

  disablePasskey(): Promise<void> {
    return this.serial(async () => {
      this.requireDek();
      const meta = { ...this.requireMeta(), passkey: null, updatedAt: this.now() };
      await store.writeMeta(meta);
      this.meta = meta;
      if (this.remote && (await this.remote.signedInEmail()) && meta.remoteSeq !== null) {
        await this.remote.setPasskey(null).catch(() => undefined);
      }
      this.emit();
    });
  }

  // ---- αποθήκευση ----
  /** Κρυπτογραφεί την τρέχουσα βάση και τη γράφει ατομικά στη συσκευή· μετά δοκιμάζει συγχρονισμό. */
  async save(): Promise<void> {
    await this.serial(async () => {
      const dek = this.requireDek();
      const snap = await encryptSnapshot(await exportDatabase(this.db), dek);
      const meta = { ...this.requireMeta(), seq: this.requireMeta().seq + 1, updatedAt: this.now() };
      await store.commitSnapshot(meta, { seq: meta.seq, ...snap, createdAt: meta.updatedAt });
      this.meta = meta;
    });
    await this.syncNow();
  }

  /**
   * Εκτελεί αλλαγή στη βάση μέσα σε SQL συναλλαγή και την αποθηκεύει κρυπτογραφημένη.
   * Αν αποτύχει η SQL ⇒ rollback. Αν αποτύχει η εγγραφή στη συσκευή ⇒ η βάση της μνήμης
   * επιστρέφει στην κατάσταση πριν από την αλλαγή, ώστε να μη φαίνεται κίνηση που δεν σώθηκε.
   */
  async transact<T>(fn: (db: Database) => T): Promise<T> {
    const db = this.db;
    const before = await exportDatabase(db);          // για επιστροφή αν δεν σωθεί στη συσκευή
    let out!: T;
    db.transaction((d) => { out = fn(d as Database); });
    try {
      await this.save();
    } catch (e) {
      const restored = await importDatabase(before);
      this._db?.close();
      this._db = restored;
      this.emit();
      throw e;
    }
    return out;
  }

  // ---- συγχρονισμός με Supabase ----
  syncNow(): Promise<SyncState> {
    return this.serial(async () => {
      this._sync = await this.doSync();
      this.emit();
      return this._sync;
    });
  }

  private async doSync(): Promise<SyncState> {
    const remote = this.remote;
    const meta = this.meta;
    if (!remote || !meta) return { kind: 'off' };
    try {
      if (!(await remote.signedInEmail())) return { kind: 'off' };
      if (meta.remoteSyncedLocalSeq === meta.seq && meta.remoteSeq !== null) {
        return { kind: 'synced', at: meta.updatedAt, remoteSeq: meta.remoteSeq };
      }
      const snap = await store.latestSnapshot();
      if (!snap || snap.seq !== meta.seq) throw new VaultError('Ασυμφωνία τοπικής έκδοσης.');
      const upload = { iv: snap.iv, ct: snap.ct, sha256: snap.sha256 };
      let remoteSeq: number;
      if (meta.remoteSeq === null) {
        // Πρώτη φορά από αυτή τη συσκευή: αν υπάρχει ήδη αντίγραφο, ΔΕΝ το αντικαθιστούμε.
        if (await remote.getVault()) return { kind: 'remote-exists' };
        remoteSeq = await remote.initVault(
          { schemaVersion: meta.schemaVersion, kdf: meta.kdf, wrappedByPhrase: meta.wrappedByPhrase, passkey: meta.passkey },
          upload, meta.deviceId);
      } else {
        remoteSeq = await remote.pushSnapshot(meta.remoteSeq, meta.schemaVersion, upload, meta.deviceId);
      }
      const next = { ...meta, remoteSeq, remoteSyncedLocalSeq: meta.seq };
      await store.writeMeta(next);
      this.meta = next;
      return { kind: 'synced', at: this.now(), remoteSeq };
    } catch (e) {
      if (e instanceof RemoteConflict) return { kind: 'conflict', remoteSeq: e.remoteSeq };
      if (e instanceof VaultError) return { kind: 'error', message: e.message };
      return navigator.onLine === false ? { kind: 'pending' } : { kind: 'error', message: (e as Error).message };
    }
  }

  /**
   * Επαναφορά από το Supabase: αντικαθιστά ό,τι υπάρχει στη συσκευή με το νεότερο αντίγραφο.
   * Καλείται ΜΟΝΟ μετά από ρητή επιβεβαίωση του χρήστη. Η αποθήκη μένει κλειδωμένη.
   */
  restoreFromRemote(): Promise<void> {
    return this.serial(async () => {
      if (!this.remote || !(await this.remote.signedInEmail())) throw new VaultError('Συνδεθείτε πρώτα στο Supabase.');
      const rv = await this.remote.getVault();
      if (!rv) throw new VaultError('Δεν υπάρχει αντίγραφο στο Supabase.');
      const rs = await this.remote.getSnapshot(rv.seq);
      const deviceId = this.meta?.deviceId ?? randomId();
      const meta: VaultMeta = {
        v: 1, seq: rs.seq, schemaVersion: rv.schemaVersion, kdf: rv.kdf, wrappedByPhrase: rv.wrappedByPhrase,
        passkey: rv.passkey, deviceId, remoteSeq: rv.seq, remoteSyncedLocalSeq: rs.seq,
        lastBackupFileAt: this.meta?.lastBackupFileAt ?? null, updatedAt: this.now(),
      };
      await store.replaceAll(meta, { seq: rs.seq, iv: rs.iv, ct: rs.ct, sha256: rs.sha256, createdAt: rs.createdAt });
      this.lock();
      this.meta = meta;
      this._sync = { kind: 'synced', at: meta.updatedAt, remoteSeq: rv.seq };
      this.emit();
    });
  }

  // ---- αρχείο αντιγράφου ----
  exportBackupFile(): Promise<BackupFile> {
    return this.serial(async () => {
      this.requireDek();
      const meta = this.requireMeta();
      const snap = await store.latestSnapshot();
      if (!snap || snap.seq !== meta.seq) throw new VaultError('Ασυμφωνία τοπικής έκδοσης.');
      const file: BackupFile = {
        format: 'mfth-backup', v: 1, createdAt: this.now(), schemaVersion: meta.schemaVersion,
        kdf: meta.kdf, wrappedByPhrase: meta.wrappedByPhrase,
        snapshot: { seq: snap.seq, iv: snap.iv, ct: toB64(snap.ct), sha256: snap.sha256 },
      };
      return file;
    });
  }

  /** Σημειώνεται μόνο όταν ο χρήστης πράγματι αποθήκευσε το αρχείο (όχι αν ακύρωσε). */
  markBackupFileSaved(at: string): Promise<void> {
    return this.serial(async () => {
      const next = { ...this.requireMeta(), lastBackupFileAt: at };
      await store.writeMeta(next);
      this.meta = next;
      this.emit();
    });
  }

  /** Ελέγχει ότι το αρχείο ανοίγει με τις λέξεις του και ότι η βάση μέσα είναι ακέραια. */
  static async inspectBackupFile(file: BackupFile, phrase: string): Promise<{ dek: CryptoKey; bytes: Uint8Array }> {
    if (file?.format !== 'mfth-backup' || file.v !== 1) throw new VaultError('Μη έγκυρο αρχείο αντιγράφου.');
    if (file.schemaVersion > SCHEMA_VERSION) throw new VaultError('Το αρχείο είναι από νεότερη έκδοση της εφαρμογής.');
    let dek: CryptoKey;
    try {
      dek = await unwrapDek(file.wrappedByPhrase, await kekFromPhrase(normalizePhrase(phrase), file.kdf));
    } catch (e) {
      if (e instanceof CryptoFailure) throw new VaultError('Οι 12 λέξεις δεν ανοίγουν αυτό το αρχείο.');
      throw e;
    }
    const bytes = await decryptSnapshot({ iv: file.snapshot.iv, ct: fromB64(file.snapshot.ct), sha256: file.snapshot.sha256 }, dek);
    (await importDatabase(bytes)).close();       // έλεγχος ακεραιότητας πριν από οποιαδήποτε αλλαγή
    return { dek, bytes };
  }

  /**
   * Επαναφορά από αρχείο. Καλείται μόνο μετά από ρητή επιβεβαίωση.
   * • Χωρίς τοπική αποθήκη: η αποθήκη δημιουργείται από το αρχείο (με τις λέξεις του αρχείου).
   * • Ξεκλείδωτη αποθήκη: τα δεδομένα του αρχείου αντικαθιστούν τα τρέχοντα ως ΝΕΑ έκδοση (το ιστορικό εκδόσεων μένει).
   */
  restoreFromFile(file: BackupFile, phrase: string): Promise<void> {
    return this.serial(async () => {
      const { dek: fileDek, bytes } = await Vault.inspectBackupFile(file, phrase);
      if (this.status === 'empty') {
        const meta: VaultMeta = {
          v: 1, seq: 1, schemaVersion: file.schemaVersion, kdf: file.kdf, wrappedByPhrase: file.wrappedByPhrase, passkey: null,
          deviceId: randomId(), remoteSeq: null, remoteSyncedLocalSeq: null, lastBackupFileAt: null, updatedAt: this.now(),
        };
        const snap = await encryptSnapshot(bytes, fileDek);
        await store.commitSnapshot(meta, { seq: 1, ...snap, createdAt: meta.updatedAt });
        this.meta = meta;
        this.dek = fileDek;
        this._db = await importDatabase(bytes);
      } else {
        const dek = this.requireDek();
        const db = await importDatabase(bytes);
        const snap = await encryptSnapshot(bytes, dek);
        const meta = { ...this.requireMeta(), seq: this.requireMeta().seq + 1, updatedAt: this.now() };
        await store.commitSnapshot(meta, { seq: meta.seq, ...snap, createdAt: meta.updatedAt });
        this._db?.close();
        this._db = db; this.meta = meta;
      }
      this.emit();
    }).then(() => this.syncNow()).then(() => undefined);
  }

  // ---- βοηθητικά ----
  private requireMeta(): VaultMeta {
    if (!this.meta) throw new VaultError('Δεν υπάρχει αποθήκη σε αυτή τη συσκευή.');
    return this.meta;
  }
  private requireDek(): CryptoKey {
    if (!this.dek) throw new VaultError('Η εφαρμογή είναι κλειδωμένη.');
    return this.dek;
  }
}

export type { StoredSnapshot };
