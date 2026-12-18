// ui/Lock — οθόνη κλειδώματος: Face ID ή 12 λέξεις.
import { useState } from 'preact/hooks';
import { errorText, useVault } from './vaultState';
import { CryptoFailure } from '../security/crypto';

export function Lock() {
  const vault = useVault();
  const [mode, setMode] = useState<'faceid' | 'words'>(vault.hasPasskey ? 'faceid' : 'words');
  const [words, setWords] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await fn(); }
    catch (e) { setError(e instanceof CryptoFailure && mode === 'words' ? 'Οι λέξεις δεν είναι σωστές.' : errorText(e)); }
    finally { setBusy(false); }
  };

  return (
    <main class="lock">
      <h1>My Finance &amp; TerraHomes</h1>
      <p class="lead">Κλειδωμένο</p>
      {mode === 'faceid' ? (
        <>
          <button class="btn wide" disabled={busy} onClick={() => run(() => vault.unlockWithPasskey())}>
            {busy ? 'Άνοιγμα…' : 'Ξεκλείδωμα με Face ID'}</button>
          <button class="btn ghost wide" disabled={busy} onClick={() => { setMode('words'); setError(''); }}>Με τις 12 λέξεις</button>
        </>
      ) : (
        <form class="form" onSubmit={(e) => { e.preventDefault(); void run(() => vault.unlockWithPhrase(words)); }}>
          <label class="field">Οι 12 λέξεις
            <textarea rows={3} autocapitalize="none" autocomplete="off" spellcheck={false} value={words}
              onInput={(e) => setWords(e.currentTarget.value)} />
          </label>
          <button class="btn wide" type="submit" disabled={busy || words.trim().split(/\s+/).length !== 12}>
            {busy ? 'Άνοιγμα…' : 'Ξεκλείδωμα'}</button>
          {vault.hasPasskey && <button class="btn ghost wide" type="button" onClick={() => { setMode('faceid'); setError(''); }}>Με Face ID</button>}
        </form>
      )}
      {error && <div class="hint bad" role="alert">{error}</div>}
    </main>
  );
}
