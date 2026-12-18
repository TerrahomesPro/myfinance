// security/crypto — κρυπτογράφηση με WebCrypto (D-021, D-022, SECURITY/WEB_PLATFORM §5).
// DEK: τυχαίο AES-256-GCM. Τυλίγεται με κλειδί από τις 12 λέξεις (PBKDF2-SHA-256) ή από passkey PRF (HKDF).
// Τα snapshots της βάσης συμπιέζονται (gzip) και κρυπτογραφούνται με AES-256-GCM και τυχαίο IV 96-bit.

const subtle = () => globalThis.crypto.subtle;
const enc = new TextEncoder();

export const PBKDF2_ITERATIONS = 600_000;
const AAD_DEK = enc.encode('mfth-dek-v1');
const AAD_SNAPSHOT = enc.encode('mfth-snapshot-v1');

export interface Sealed { iv: string; ct: string }                 // base64
export interface KdfParams { alg: 'PBKDF2-SHA256'; iterations: number; salt: string }

export const randomBytes = (n: number): Uint8Array => globalThis.crypto.getRandomValues(new Uint8Array(n));

export function toB64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export function fromB64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
export const toB64Url = (b: Uint8Array) => toB64(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const fromB64Url = (s: string) => fromB64(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
export const sha256Hex = async (data: Uint8Array) => hex(await subtle().digest('SHA-256', data as BufferSource));

export class CryptoFailure extends Error {
  constructor(message: string) { super(message); this.name = 'CryptoFailure'; }
}

/** Νέο κλειδί δεδομένων. Extractable μόνο για να τυλιχτεί ξανά (π.χ. νέο passkey). Ζει μόνο στη μνήμη. */
export const generateDek = (): Promise<CryptoKey> =>
  subtle().generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);

export function newKdfParams(iterations = PBKDF2_ITERATIONS): KdfParams {
  return { alg: 'PBKDF2-SHA256', iterations, salt: toB64(randomBytes(16)) };
}

/** Κλειδί περιτυλίγματος από τις 12 λέξεις. */
export async function kekFromPhrase(phrase: string, kdf: KdfParams): Promise<CryptoKey> {
  const base = await subtle().importKey('raw', enc.encode(phrase.normalize('NFKD')), 'PBKDF2', false, ['deriveKey']);
  return subtle().deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: fromB64(kdf.salt) as BufferSource, iterations: kdf.iterations },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/** Κλειδί περιτυλίγματος από την έξοδο PRF του passkey (Face ID). */
export async function kekFromPrf(prfOutput: Uint8Array): Promise<CryptoKey> {
  const base = await subtle().importKey('raw', prfOutput as BufferSource, 'HKDF', false, ['deriveKey']);
  return subtle().deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: enc.encode('mfth-kek-prf-v1') },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function wrapDek(dek: CryptoKey, kek: CryptoKey): Promise<Sealed> {
  const raw = new Uint8Array(await subtle().exportKey('raw', dek));
  const iv = randomBytes(12);
  const ct = await subtle().encrypt({ name: 'AES-GCM', iv: iv as BufferSource, additionalData: AAD_DEK }, kek, raw);
  raw.fill(0);
  return { iv: toB64(iv), ct: toB64(new Uint8Array(ct)) };
}

export async function unwrapDek(sealed: Sealed, kek: CryptoKey): Promise<CryptoKey> {
  let raw: Uint8Array;
  try {
    raw = new Uint8Array(await subtle().decrypt({ name: 'AES-GCM', iv: fromB64(sealed.iv) as BufferSource, additionalData: AAD_DEK },
      kek, fromB64(sealed.ct) as BufferSource));
  } catch {
    throw new CryptoFailure('Λάθος λέξεις ανάκτησης ή μη έγκυρο κλειδί.');
  }
  const key = await subtle().importKey('raw', raw as BufferSource, { name: 'AES-GCM' }, true, ['encrypt', 'decrypt']);
  raw.fill(0);
  return key;
}

async function pipe(data: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Response(new Blob([data as BlobPart]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}

export interface EncryptedSnapshot { iv: string; ct: Uint8Array; sha256: string }

export async function encryptSnapshot(dbBytes: Uint8Array, dek: CryptoKey): Promise<EncryptedSnapshot> {
  const packed = await pipe(dbBytes, new CompressionStream('gzip'));
  const iv = randomBytes(12);
  const ct = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv: iv as BufferSource, additionalData: AAD_SNAPSHOT }, dek, packed as BufferSource));
  return { iv: toB64(iv), ct, sha256: await sha256Hex(ct) };
}

export async function decryptSnapshot(s: EncryptedSnapshot, dek: CryptoKey): Promise<Uint8Array> {
  if ((await sha256Hex(s.ct)) !== s.sha256) throw new CryptoFailure('Το αντίγραφο είναι αλλοιωμένο (έλεγχος SHA-256).');
  let packed: Uint8Array;
  try {
    packed = new Uint8Array(await subtle().decrypt({ name: 'AES-GCM', iv: fromB64(s.iv) as BufferSource, additionalData: AAD_SNAPSHOT }, dek, s.ct as BufferSource));
  } catch {
    throw new CryptoFailure('Το αντίγραφο δεν ανοίγει με αυτό το κλειδί ή είναι αλλοιωμένο.');
  }
  return pipe(packed, new DecompressionStream('gzip'));
}
