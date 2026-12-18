// security/phrase — 12 λέξεις ανάκτησης (BIP-39, 128 bit, με checksum που πιάνει τα τυπογραφικά λάθη).
// Παράγονται από την εφαρμογή· ο χρήστης δεν τις επιλέγει (D-026).
import { generateMnemonic, validateMnemonic } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english.js';

export const newRecoveryPhrase = (): string => generateMnemonic(wordlist, 128);
export const normalizePhrase = (input: string): string => input.trim().toLowerCase().split(/\s+/).join(' ');
export const isValidPhrase = (input: string): boolean => validateMnemonic(normalizePhrase(input), wordlist);

/** Τρεις τυχαίες θέσεις (1–12) για επιβεβαίωση ότι ο χρήστης κράτησε τις λέξεις. */
export function confirmationPositions(): number[] {
  const pos = new Set<number>();
  const r = new Uint8Array(16);
  globalThis.crypto.getRandomValues(r);
  for (const x of r) { pos.add((x % 12) + 1); if (pos.size === 3) break; }
  while (pos.size < 3) pos.add(pos.size + 1);
  return [...pos].sort((a, b) => a - b);
}
