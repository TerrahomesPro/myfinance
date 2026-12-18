// data/remote — κρυπτογραφημένο αντίγραφο στο Supabase του ιδιοκτήτη (D-026, WEB_PLATFORM §6α).
// Στέλνονται ΜΟΝΟ: κρυπτογραφημένο snapshot (base64), SHA-256, τυλιγμένο κλειδί και παράμετροι KDF.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { fromB64, toB64, type KdfParams, type Sealed } from '../security/crypto';
import type { PasskeyInfo } from '../security/passkey';

export const SUPABASE_URL = 'https://svwnfttwlswwvlksized.supabase.co';
// Δημόσιο (publishable) κλειδί: επιτρέπει μόνο ό,τι αφήνουν τα RLS και οι συναρτήσεις mfth_*.
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_F1zkikO3vncntIdRbIEkBA_N0V4Uv38';

export interface RemoteVault {
  seq: number; schemaVersion: number; kdf: KdfParams; wrappedByPhrase: Sealed;
  passkey: (PasskeyInfo & { wrapped: Sealed }) | null; updatedAt: string;
}
export interface RemoteSnapshot { seq: number; iv: string; ct: Uint8Array; sha256: string; createdAt: string }
export interface SnapshotUpload { iv: string; ct: Uint8Array; sha256: string }

export class RemoteConflict extends Error {
  constructor(public readonly remoteSeq: number) {
    super('Υπάρχει νεότερο αντίγραφο στο Supabase από άλλη συσκευή.');
    this.name = 'RemoteConflict';
  }
}
export class RemoteError extends Error {
  constructor(message: string) { super(message); this.name = 'RemoteError'; }
}

/** Ό,τι χρειάζεται ο συγχρονισμός. Υλοποιείται από το Supabase και, στα tests, από ψεύτικο server. */
export interface RemoteApi {
  signedInEmail(): Promise<string | null>;
  getVault(): Promise<RemoteVault | null>;
  getSnapshot(seq: number): Promise<RemoteSnapshot>;
  initVault(v: Omit<RemoteVault, 'seq' | 'updatedAt'>, snap: SnapshotUpload, deviceId: string): Promise<number>;
  pushSnapshot(prevSeq: number, schemaVersion: number, snap: SnapshotUpload, deviceId: string): Promise<number>;
  setPasskey(p: RemoteVault['passkey']): Promise<void>;
}

function translate(message: string): Error {
  if (message.includes('mfth_not_member')) return new RemoteError('Αυτός ο λογαριασμός δεν έχει πρόσβαση στην αποθήκη του My Finance.');
  if (message.includes('mfth_vault_exists')) return new RemoteError('Υπάρχει ήδη αντίγραφο στο Supabase. Κάντε επαναφορά από αυτό.');
  const c = /mfth_conflict:(\d+)/.exec(message);
  if (c) return new RemoteConflict(Number(c[1]));
  return new RemoteError(`Supabase: ${message}`);
}

export class SupabaseRemote implements RemoteApi {
  readonly client: SupabaseClient;
  constructor(client?: SupabaseClient) {
    this.client = client ?? createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: true, storageKey: 'mfth-auth', autoRefreshToken: true },
    });
  }

  async signIn(email: string, password: string): Promise<void> {
    const { error } = await this.client.auth.signInWithPassword({ email, password });
    if (error) throw new RemoteError('Λάθος email ή κωδικός.');
  }
  async signOut(): Promise<void> { await this.client.auth.signOut(); }

  async signedInEmail(): Promise<string | null> {
    const { data } = await this.client.auth.getSession();
    return data.session?.user.email ?? null;
  }

  async getVault(): Promise<RemoteVault | null> {
    const { data, error } = await this.client.from('mfth_vault')
      .select('seq, schema_version, kdf, wrapped_dek_phrase, passkey, updated_at').maybeSingle();
    if (error) throw translate(error.message);
    if (!data) return null;
    return { seq: Number(data.seq), schemaVersion: data.schema_version, kdf: data.kdf, wrappedByPhrase: data.wrapped_dek_phrase,
             passkey: data.passkey, updatedAt: data.updated_at };
  }

  async getSnapshot(seq: number): Promise<RemoteSnapshot> {
    const { data, error } = await this.client.from('mfth_snapshot')
      .select('seq, iv, ciphertext, sha256, created_at').eq('seq', seq).single();
    if (error) throw translate(error.message);
    return { seq: Number(data.seq), iv: data.iv, ct: fromB64(data.ciphertext), sha256: data.sha256, createdAt: data.created_at };
  }

  async initVault(v: Omit<RemoteVault, 'seq' | 'updatedAt'>, snap: SnapshotUpload, deviceId: string): Promise<number> {
    const { data, error } = await this.client.rpc('mfth_init_vault', {
      p_kdf: v.kdf, p_wrapped: v.wrappedByPhrase, p_passkey: v.passkey, p_schema: v.schemaVersion,
      p_iv: snap.iv, p_ciphertext: toB64(snap.ct), p_sha256: snap.sha256, p_device: deviceId, p_size: snap.ct.length,
    });
    if (error) throw translate(error.message);
    return Number(data);
  }

  async pushSnapshot(prevSeq: number, schemaVersion: number, snap: SnapshotUpload, deviceId: string): Promise<number> {
    const { data, error } = await this.client.rpc('mfth_push_snapshot', {
      p_prev_seq: prevSeq, p_schema: schemaVersion, p_iv: snap.iv, p_ciphertext: toB64(snap.ct),
      p_sha256: snap.sha256, p_device: deviceId, p_size: snap.ct.length,
    });
    if (error) throw translate(error.message);
    return Number(data);
  }

  async setPasskey(p: RemoteVault['passkey']): Promise<void> {
    const { error } = await this.client.rpc('mfth_set_passkey', { p_passkey: p });
    if (error) throw translate(error.message);
  }
}
