// Φάση 5 — κρυπτογράφηση, 12 λέξεις, βάση σε bytes και πίσω.
import { describe, expect, it } from 'vitest';
import {
  CryptoFailure, decryptSnapshot, encryptSnapshot, generateDek, kekFromPhrase, kekFromPrf, newKdfParams, unwrapDek, wrapDek,
  fromB64Url, toB64Url,
} from '../src/security/crypto';
import { confirmationPositions, isValidPhrase, newRecoveryPhrase, normalizePhrase } from '../src/security/phrase';
import { exportDatabase, importDatabase, openFreshDatabase } from '../src/data/database';

const FAST = 1000; // λίγες επαναλήψεις PBKDF2 μόνο στα tests (στην εφαρμογή 600.000)

describe('12 λέξεις ανάκτησης', () => {
  it('παράγονται 12 έγκυρες και διαφορετικές κάθε φορά', () => {
    const a = newRecoveryPhrase(), b = newRecoveryPhrase();
    expect(a.split(' ')).toHaveLength(12);
    expect(isValidPhrase(a)).toBe(true);
    expect(a).not.toBe(b);
  });
  it('κεφαλαία και κενά δεν πειράζουν, τυπογραφικό λάθος απορρίπτεται', () => {
    const p = newRecoveryPhrase();
    expect(isValidPhrase(`  ${p.toUpperCase().replace(/ /g, '   ')} `)).toBe(true);
    expect(isValidPhrase('abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about')).toBe(true);
    expect(isValidPhrase('abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon')).toBe(false);
    expect(isValidPhrase('abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abuot')).toBe(false);
    expect(isValidPhrase('ένα δύο τρία')).toBe(false);
  });
  it('3 διαφορετικές θέσεις επιβεβαίωσης από 1 έως 12', () => {
    for (let i = 0; i < 200; i++) {
      const p = confirmationPositions();
      expect(new Set(p).size).toBe(3);
      for (const x of p) { expect(x).toBeGreaterThanOrEqual(1); expect(x).toBeLessThanOrEqual(12); }
    }
  });
});

describe('Κλειδιά', () => {
  it('το DEK τυλίγεται και ξετυλίγεται μόνο με τις σωστές λέξεις', async () => {
    const dek = await generateDek();
    const phrase = newRecoveryPhrase();
    const kdf = newKdfParams(FAST);
    const sealed = await wrapDek(dek, await kekFromPhrase(phrase, kdf));
    const back = await unwrapDek(sealed, await kekFromPhrase(normalizePhrase(phrase.toUpperCase()), kdf));
    const raw1 = new Uint8Array(await crypto.subtle.exportKey('raw', dek));
    const raw2 = new Uint8Array(await crypto.subtle.exportKey('raw', back));
    expect(raw2).toEqual(raw1);
    await expect(unwrapDek(sealed, await kekFromPhrase(newRecoveryPhrase(), kdf))).rejects.toBeInstanceOf(CryptoFailure);
  });
  it('το DEK τυλίγεται με την έξοδο PRF του Face ID', async () => {
    const dek = await generateDek();
    const prf = crypto.getRandomValues(new Uint8Array(32));
    const sealed = await wrapDek(dek, await kekFromPrf(prf));
    await expect(unwrapDek(sealed, await kekFromPrf(prf))).resolves.toBeDefined();
    await expect(unwrapDek(sealed, await kekFromPrf(crypto.getRandomValues(new Uint8Array(32))))).rejects.toBeInstanceOf(CryptoFailure);
  });
  it('base64url πάει και έρχεται', () => {
    const b = crypto.getRandomValues(new Uint8Array(37));
    expect(fromB64Url(toB64Url(b))).toEqual(b);
  });
});

describe('Κρυπτογραφημένο αντίγραφο της βάσης', () => {
  it('βάση → bytes → κρυπτογράφηση → αποκρυπτογράφηση → ίδια βάση', async () => {
    const db = await openFreshDatabase();
    db.exec("INSERT INTO app_meta(key, value) VALUES ('test', 'Καλημέρα €')");
    const dek = await generateDek();
    const snap = await encryptSnapshot(await exportDatabase(db), dek);
    db.close();
    const plainText = new TextDecoder('latin1').decode(snap.ct);
    expect(plainText).not.toContain('SQLite format');
    const back = await importDatabase(await decryptSnapshot(snap, dek));
    expect(back.selectValue("SELECT value FROM app_meta WHERE key = 'test'")).toBe('Καλημέρα €');
    expect(back.selectValue('PRAGMA foreign_keys')).toBe(1);
    back.close();
  });
  it('αλλοιωμένο ή με λάθος κλειδί αντίγραφο απορρίπτεται', async () => {
    const db = await openFreshDatabase();
    const dek = await generateDek();
    const snap = await encryptSnapshot(await exportDatabase(db), dek);
    db.close();
    const tampered = { ...snap, ct: snap.ct.slice() };
    tampered.ct[10] ^= 1;
    await expect(decryptSnapshot(tampered, dek)).rejects.toThrow(/SHA-256/);
    await expect(decryptSnapshot({ ...tampered, sha256: await sha(tampered.ct) }, dek)).rejects.toBeInstanceOf(CryptoFailure);
    await expect(decryptSnapshot(snap, await generateDek())).rejects.toBeInstanceOf(CryptoFailure);
  });
  it('bytes που δεν είναι βάση SQLite απορρίπτονται', async () => {
    await expect(importDatabase(crypto.getRandomValues(new Uint8Array(4096)))).rejects.toThrow();
  });
});

async function sha(b: Uint8Array) {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', b as BufferSource))].map((x) => x.toString(16).padStart(2, '0')).join('');
}
