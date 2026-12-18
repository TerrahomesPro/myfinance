// security/passkey — Face ID μέσω passkey με επέκταση PRF (D-022).
// Το passkey δεν χρησιμοποιείται για σύνδεση σε server: η έξοδος PRF (32 bytes, ίδια σε κάθε συσκευή
// του ίδιου iCloud Keychain) γίνεται κλειδί που ξεκλειδώνει το DEK. Χωρίς Face ID δεν παράγεται.
import { fromB64Url, randomBytes, toB64Url } from './crypto';

export interface PasskeyInfo { credentialId: string; prfSalt: string }

type PrfResults = { prf?: { enabled?: boolean; results?: { first?: ArrayBuffer } } };

export class PasskeyUnavailable extends Error {
  constructor(message: string) { super(message); this.name = 'PasskeyUnavailable'; }
}

export async function passkeySupported(): Promise<boolean> {
  const pkc = (globalThis as { PublicKeyCredential?: { isUserVerifyingPlatformAuthenticatorAvailable?: () => Promise<boolean> } }).PublicKeyCredential;
  return !!pkc?.isUserVerifyingPlatformAuthenticatorAvailable && (await pkc.isUserVerifyingPlatformAuthenticatorAvailable());
}

/** Δημιουργεί passkey και επιστρέφει τα στοιχεία του μαζί με την έξοδο PRF. */
export async function registerPasskey(): Promise<{ info: PasskeyInfo; prf: Uint8Array }> {
  const prfSalt = randomBytes(32);
  const cred = (await navigator.credentials.create({
    publicKey: {
      rp: { name: 'My Finance & TerraHomes' },
      user: { id: randomBytes(16) as BufferSource, name: 'My Finance', displayName: 'My Finance & TerraHomes' },
      challenge: randomBytes(32) as BufferSource,
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { residentKey: 'required', userVerification: 'required', authenticatorAttachment: 'platform' },
      timeout: 120_000,
      extensions: { prf: { eval: { first: prfSalt } } } as AuthenticationExtensionsClientInputs,
    },
  })) as PublicKeyCredential | null;
  if (!cred) throw new PasskeyUnavailable('Δεν δημιουργήθηκε passkey.');
  const ext = cred.getClientExtensionResults() as PrfResults;
  if (ext.prf?.enabled === false) throw new PasskeyUnavailable('Η συσκευή δεν δίνει κλειδί κρυπτογράφησης από το Face ID (PRF).');
  const info = { credentialId: toB64Url(new Uint8Array(cred.rawId)), prfSalt: toB64Url(prfSalt) };
  const first = ext.prf?.results?.first;
  // Σε κάποιες εκδόσεις iOS το PRF δεν επιστρέφεται στη δημιουργία· τότε ζητάμε δεύτερο Face ID.
  const prf = first ? new Uint8Array(first) : await evaluatePasskey(info);
  return { info, prf };
}

/** Ζητά Face ID και επιστρέφει την έξοδο PRF για το συγκεκριμένο passkey. */
export async function evaluatePasskey(info: PasskeyInfo): Promise<Uint8Array> {
  const cred = (await navigator.credentials.get({
    publicKey: {
      challenge: randomBytes(32) as BufferSource,
      allowCredentials: [{ type: 'public-key', id: fromB64Url(info.credentialId) as BufferSource }],
      userVerification: 'required',
      timeout: 120_000,
      extensions: { prf: { eval: { first: fromB64Url(info.prfSalt) } } } as AuthenticationExtensionsClientInputs,
    },
  })) as PublicKeyCredential | null;
  const first = (cred?.getClientExtensionResults() as PrfResults | undefined)?.prf?.results?.first;
  if (!first) throw new PasskeyUnavailable('Το Face ID δεν έδωσε κλειδί. Χρησιμοποιήστε τις 12 λέξεις.');
  return new Uint8Array(first);
}
