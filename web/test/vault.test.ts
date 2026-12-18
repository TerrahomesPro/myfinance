// Φάση 5 — αποθήκη: δημιουργία, κλείδωμα, Face ID, ατομική αποθήκευση, Supabase (ψεύτικος server), αρχείο αντιγράφου.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { Vault, VaultError, type PasskeyOps } from '../src/data/vault';
import * as store from '../src/data/localStore';
import { RemoteConflict, type RemoteApi, type RemoteSnapshot, type RemoteVault, type SnapshotUpload } from '../src/data/remote';
import { newRecoveryPhrase } from '../src/security/phrase';
import { CryptoFailure } from '../src/security/crypto';

const FAST = 1000;

/** Ψεύτικος Supabase με τους ίδιους κανόνες με τις συναρτήσεις mfth_* (έλεγχος έκδοσης). */
class FakeRemote implements RemoteApi {
  email: string | null = 'owner@example.test';
  vault: (RemoteVault & { device: string }) | null = null;
  snaps = new Map<number, RemoteSnapshot>();
  offline = false;
  async signedInEmail() { return this.email; }
  private net() { if (this.offline) throw new TypeError('Failed to fetch'); }
  async getVault() { this.net(); return this.vault ? { ...this.vault } : null; }
  async getSnapshot(seq: number) { this.net(); const s = this.snaps.get(seq); if (!s) throw new Error('no snapshot'); return s; }
  async initVault(v: Omit<RemoteVault, 'seq' | 'updatedAt'>, snap: SnapshotUpload, device: string) {
    this.net();
    if (this.vault) throw new Error('mfth_vault_exists');
    this.vault = { ...v, seq: 1, updatedAt: 'now', device };
    this.snaps.set(1, { seq: 1, ...snap, createdAt: 'now' });
    return 1;
  }
  async pushSnapshot(prev: number, schemaVersion: number, snap: SnapshotUpload, device: string) {
    this.net();
    if (!this.vault) throw new Error('no vault');
    if (this.vault.seq !== prev) throw new RemoteConflict(this.vault.seq);
    const seq = prev + 1;
    this.vault = { ...this.vault, seq, schemaVersion, device };
    this.snaps.set(seq, { seq, ...snap, createdAt: 'now' });
    return seq;
  }
  async setPasskey(p: RemoteVault['passkey']) { if (this.vault) this.vault.passkey = p; }
}

/** Ψεύτικο Face ID: σταθερή έξοδος PRF ανά passkey. */
function fakePasskey(): PasskeyOps & { cancel: boolean } {
  const prf = crypto.getRandomValues(new Uint8Array(32));
  const ops = {
    cancel: false,
    async register() { return { info: { credentialId: 'cred', prfSalt: 'salt' }, prf: prf.slice() }; },
    async evaluate() { if (ops.cancel) throw new Error('NotAllowedError'); return prf.slice(); },
  };
  return ops;
}

function freshDevice() {
  globalThis.indexedDB = new IDBFactory();
  store.resetConnectionForTests();
}

const addRow = (v: Vault, key: string, value: string) =>
  v.transact((db) => db.exec({ sql: 'INSERT INTO app_meta(key, value) VALUES (?, ?)', bind: [key, value] }));
const readRow = (v: Vault, key: string) => v.db.selectValue('SELECT value FROM app_meta WHERE key = ?', [key]);

beforeEach(freshDevice);

describe('Αποθήκη στη συσκευή', () => {
  it('δημιουργία → αποθήκευση → κλείδωμα → ξεκλείδωμα με λέξεις', async () => {
    const phrase = newRecoveryPhrase();
    const v = new Vault({ remote: null, kdfIterations: FAST });
    expect(await v.init()).toBe('empty');
    await v.create(phrase);
    expect(v.status).toBe('unlocked');
    await addRow(v, 'a', 'πρώτη');
    expect(v.localSeq).toBe(2);
    v.lock();
    expect(v.status).toBe('locked');
    expect(() => v.db).toThrow(VaultError);

    const again = new Vault({ remote: null, kdfIterations: FAST });          // σαν να ξανανοίγει η εφαρμογή
    expect(await again.init()).toBe('locked');
    await expect(again.unlockWithPhrase(newRecoveryPhrase())).rejects.toBeInstanceOf(CryptoFailure);
    await again.unlockWithPhrase(phrase.toUpperCase());
    expect(readRow(again, 'a')).toBe('πρώτη');
  });

  it('στη συσκευή δεν υπάρχει τίποτα αναγνώσιμο', async () => {
    const v = new Vault({ remote: null, kdfIterations: FAST });
    await v.init(); await v.create(newRecoveryPhrase());
    await addRow(v, 'secret', 'ΜΥΣΤΙΚΟ-123');
    for (const s of await store.listSnapshots()) {
      const text = new TextDecoder('latin1').decode(s.ct);
      expect(text).not.toContain('SQLite format');
      expect(text).not.toContain('123');
    }
    expect(JSON.stringify(await store.readMeta())).not.toContain('ΜΥΣΤΙΚΟ');
  });

  it('κρατούνται μόνο οι 2 τελευταίες εκδόσεις', async () => {
    const v = new Vault({ remote: null, kdfIterations: FAST });
    await v.init(); await v.create(newRecoveryPhrase());
    for (let i = 0; i < 5; i++) await addRow(v, `k${i}`, String(i));
    expect((await store.listSnapshots()).map((s) => s.seq)).toEqual([6, 5]);
  });

  it('αποτυχημένη αλλαγή δεν αποθηκεύεται (rollback)', async () => {
    const v = new Vault({ remote: null, kdfIterations: FAST });
    await v.init(); await v.create(newRecoveryPhrase());
    await addRow(v, 'x', '1');
    await expect(addRow(v, 'x', '2')).rejects.toThrow();                 // διπλό κλειδί
    expect(v.localSeq).toBe(2);
    expect(readRow(v, 'x')).toBe('1');
  });

  it('αν αποτύχει η εγγραφή στη συσκευή, η αλλαγή δεν μένει στη μνήμη', async () => {
    const v = new Vault({ remote: null, kdfIterations: FAST });
    await v.init(); await v.create(newRecoveryPhrase());
    await addRow(v, 'x', '1');
    const idb = globalThis.indexedDB;
    store.resetConnectionForTests();
    globalThis.indexedDB = { open: () => { throw new Error('QuotaExceededError'); } } as unknown as IDBFactory;
    await expect(addRow(v, 'y', '2')).rejects.toThrow();
    globalThis.indexedDB = idb;
    store.resetConnectionForTests();
    expect(readRow(v, 'y')).toBeUndefined();
    expect(readRow(v, 'x')).toBe('1');
    expect(v.localSeq).toBe(2);
  });

  it('δεύτερη δημιουργία πάνω σε υπάρχουσα αποθήκη απαγορεύεται', async () => {
    const v = new Vault({ remote: null, kdfIterations: FAST });
    await v.init(); await v.create(newRecoveryPhrase());
    const w = new Vault({ remote: null, kdfIterations: FAST });
    await w.init();
    await expect(w.create(newRecoveryPhrase())).rejects.toThrow(/ήδη/);
  });

  it('Face ID: ξεκλείδωμα χωρίς λέξεις, ακύρωση δεν ξεκλειδώνει', async () => {
    const pk = fakePasskey();
    const v = new Vault({ remote: null, kdfIterations: FAST, passkey: pk });
    await v.init(); await v.create(newRecoveryPhrase());
    await addRow(v, 'a', '1');
    await v.enablePasskey();
    expect(v.hasPasskey).toBe(true);
    v.lock();
    pk.cancel = true;
    await expect(v.unlockWithPasskey()).rejects.toThrow();
    expect(v.status).toBe('locked');
    pk.cancel = false;
    await v.unlockWithPasskey();
    expect(readRow(v, 'a')).toBe('1');
  });
});

describe('Αντίγραφο στο Supabase (ψεύτικος server)', () => {
  it('πρώτη αποθήκευση δημιουργεί την αποθήκη, οι επόμενες ανεβαίνουν με τη σειρά', async () => {
    const remote = new FakeRemote();
    const v = new Vault({ remote, kdfIterations: FAST });
    await v.init(); await v.create(newRecoveryPhrase());
    expect(await v.syncNow()).toMatchObject({ kind: 'synced', remoteSeq: 1 });
    await addRow(v, 'a', '1');
    expect(v.sync).toMatchObject({ kind: 'synced', remoteSeq: 2 });
    expect(remote.vault?.seq).toBe(2);
    expect(new TextDecoder('latin1').decode(remote.snaps.get(2)!.ct)).not.toContain('SQLite format');
  });

  it('χωρίς σύνδεση στο Supabase: off· χωρίς δίκτυο: ανεβαίνει αργότερα', async () => {
    const remote = new FakeRemote();
    remote.email = null;
    const v = new Vault({ remote, kdfIterations: FAST });
    await v.init(); await v.create(newRecoveryPhrase());
    expect(await v.syncNow()).toEqual({ kind: 'off' });
    remote.email = 'owner@example.test';
    remote.offline = true;
    await addRow(v, 'a', '1');
    expect(['pending', 'error']).toContain(v.sync.kind);
    remote.offline = false;
    expect(await v.syncNow()).toMatchObject({ kind: 'synced', remoteSeq: 1 });
    expect(remote.snaps.size).toBe(1);
  });

  it('νέα συσκευή: επαναφορά από Supabase με τις ίδιες λέξεις', async () => {
    const remote = new FakeRemote();
    const phrase = newRecoveryPhrase();
    const a = new Vault({ remote, kdfIterations: FAST });
    await a.init(); await a.create(phrase);
    await addRow(a, 'a', 'από iPhone');

    freshDevice();                                                    // «διαγράφηκε το εικονίδιο»
    const b = new Vault({ remote, kdfIterations: FAST });
    expect(await b.init()).toBe('empty');
    await b.restoreFromRemote();
    expect(b.status).toBe('locked');
    await b.unlockWithPhrase(phrase);
    expect(readRow(b, 'a')).toBe('από iPhone');
    await addRow(b, 'b', 'συνέχεια');                                 // A: τοπικά 2 → Supabase 1· B: Supabase 2
    expect(remote.vault?.seq).toBe(2);
  });

  it('νέα κενή αποθήκη ενώ υπάρχει αντίγραφο: ΔΕΝ αντικαθίσταται', async () => {
    const remote = new FakeRemote();
    const a = new Vault({ remote, kdfIterations: FAST });
    await a.init(); await a.create(newRecoveryPhrase());
    await a.syncNow();
    freshDevice();
    const b = new Vault({ remote, kdfIterations: FAST });
    await b.init(); await b.create(newRecoveryPhrase());
    expect(await b.syncNow()).toEqual({ kind: 'remote-exists' });
    expect(remote.vault?.seq).toBe(1);
  });

  it('σύγκρουση με άλλη συσκευή: δεν γράφει από πάνω, ο χρήστης επιλέγει επαναφορά', async () => {
    const remote = new FakeRemote();
    const phrase = newRecoveryPhrase();
    const a = new Vault({ remote, kdfIterations: FAST });
    await a.init(); await a.create(phrase);
    await addRow(a, 'a', 'A1');                                        // remote 1
    expect(remote.vault?.seq).toBe(1);
    const otherDevice = remote.snaps.get(1)!;                          // άλλη συσκευή ανεβάζει έκδοση 2
    await remote.pushSnapshot(1, 1, otherDevice, 'other');
    await addRow(a, 'b', 'A2');
    expect(a.sync).toEqual({ kind: 'conflict', remoteSeq: 2 });
    expect(remote.vault?.seq).toBe(2);                                 // τίποτα δεν γράφτηκε από πάνω
    expect(readRow(a, 'b')).toBe('A2');                                // τα τοπικά δεδομένα μένουν μέχρι να αποφασίσει
    await a.restoreFromRemote();                                       // μόνο μετά από ρητή επιλογή
    await a.unlockWithPhrase(phrase);
    expect(readRow(a, 'b')).toBeUndefined();
    await addRow(a, 'c', 'μετά');
    expect(a.sync).toMatchObject({ kind: 'synced', remoteSeq: 3 });
  });
});

describe('Αρχείο αντιγράφου', () => {
  it('εξαγωγή και επαναφορά σε άδεια συσκευή μόνο με τις λέξεις του αρχείου', async () => {
    const phrase = newRecoveryPhrase();
    const v = new Vault({ remote: null, kdfIterations: FAST });
    await v.init(); await v.create(phrase);
    await addRow(v, 'a', 'αρχείο');
    const file = JSON.parse(JSON.stringify(await v.exportBackupFile()));
    expect(v.lastBackupFileAt).toBeNull();
    await v.markBackupFileSaved(file.createdAt);
    expect(v.lastBackupFileAt).toBe(file.createdAt);
    expect(JSON.stringify(file)).not.toContain('αρχείο');

    freshDevice();
    const w = new Vault({ remote: null, kdfIterations: FAST });
    await w.init();
    await expect(w.restoreFromFile(file, newRecoveryPhrase())).rejects.toThrow(/δεν ανοίγουν/);
    expect(w.status).toBe('empty');
    await w.restoreFromFile(file, phrase);
    expect(w.status).toBe('unlocked');
    expect(readRow(w, 'a')).toBe('αρχείο');
    w.lock();
    await w.unlockWithPhrase(phrase);
    expect(readRow(w, 'a')).toBe('αρχείο');
  });

  it('επαναφορά πάνω σε ξεκλείδωτη αποθήκη = νέα έκδοση, τα κλειδιά της συσκευής μένουν', async () => {
    const p1 = newRecoveryPhrase();
    const v = new Vault({ remote: null, kdfIterations: FAST });
    await v.init(); await v.create(p1);
    await addRow(v, 'a', 'παλιό');
    const file = await v.exportBackupFile();
    await addRow(v, 'b', 'νέο');
    const seq = v.localSeq;
    await v.restoreFromFile(file, p1);
    expect(v.localSeq).toBe(seq + 1);
    expect(readRow(v, 'a')).toBe('παλιό');
    expect(readRow(v, 'b')).toBeUndefined();
    v.lock();
    await v.unlockWithPhrase(p1);
    expect(readRow(v, 'a')).toBe('παλιό');
  });

  it('αλλοιωμένο ή ξένο αρχείο απορρίπτεται χωρίς αλλαγές', async () => {
    const phrase = newRecoveryPhrase();
    const v = new Vault({ remote: null, kdfIterations: FAST });
    await v.init(); await v.create(phrase);
    const file = await v.exportBackupFile();
    const seq = v.localSeq;
    const bad = { ...file, snapshot: { ...file.snapshot, ct: 'A' + file.snapshot.ct.slice(1) } };
    await expect(v.restoreFromFile(bad, phrase)).rejects.toThrow();
    await expect(v.restoreFromFile({ format: 'other' } as never, phrase)).rejects.toThrow(/Μη έγκυρο/);
    expect(v.localSeq).toBe(seq);
  });
});
