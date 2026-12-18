// ui/vaultState — μία αποθήκη για όλη την εφαρμογή και hook που ξαναζωγραφίζει την οθόνη όταν αλλάζει.
import { useEffect, useReducer } from 'preact/hooks';
import { Vault } from '../data/vault';
import { SupabaseRemote } from '../data/remote';

export const remote = new SupabaseRemote();
export const vault = new Vault({ remote });

export function useVault(): Vault {
  const [, bump] = useReducer((n: number, _: number) => n + 1, 0);
  useEffect(() => vault.subscribe(() => bump(0)), []);
  return vault;
}

/** Ζητά από το Safari να μη σβήσει τα δεδομένα της εφαρμογής (μόνιμη αποθήκευση). */
export async function requestPersistence(): Promise<boolean> {
  try {
    if (!navigator.storage || !('persist' in navigator.storage)) return false;
    return (await navigator.storage.persisted()) || (await navigator.storage.persist());
  } catch { return false; }
}

export const errorText = (e: unknown): string => {
  const err = e as { name?: string; message?: string };
  if (err?.name === 'NotAllowedError') return 'Το Face ID ακυρώθηκε ή έληξε ο χρόνος.';
  return err?.message || 'Άγνωστο σφάλμα.';
};

export function formatWhen(iso: string | null): string {
  if (!iso) return 'ποτέ';
  return new Intl.DateTimeFormat('el-GR', { timeZone: 'Europe/Athens', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
    .format(new Date(iso));
}

/** Αποθήκευση του αρχείου αντιγράφου: φύλλο κοινοποίησης στο iPhone (Αρχεία, AirDrop, email), αλλιώς λήψη. */
export async function saveBackupFile(json: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Athens' }).format(new Date());
  const name = `myfinance-backup-${day}.json`;
  const file = new File([json], name, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Αντίγραφο My Finance' }); return 'shared'; }
    catch (e) { if ((e as Error).name === 'AbortError') return 'cancelled'; }
  }
  const url = URL.createObjectURL(file);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'downloaded';
}
