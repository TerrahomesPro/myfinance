// ui/Setup — πρώτη ρύθμιση: 12 λέξεις → επιβεβαίωση → Face ID → σύνδεση Supabase. Ή επαναφορά από αντίγραφο.
import { useMemo, useState } from 'preact/hooks';
import { confirmationPositions, newRecoveryPhrase, normalizePhrase } from '../security/phrase';
import { passkeySupported } from '../security/passkey';
import type { BackupFile } from '../data/vault';
import { errorText, requestPersistence, useVault } from './vaultState';
import { SignInForm } from './SignInForm';

type Step = 'welcome' | 'words' | 'confirm' | 'faceid' | 'cloud' | 'restore' | 'restore-cloud' | 'restore-file';

export function Setup({ onDone }: { onDone: () => void }) {
  const vault = useVault();
  const [step, setStep] = useState<Step>('welcome');
  const [phrase] = useState(newRecoveryPhrase);
  const words = phrase.split(' ');
  const positions = useMemo(confirmationPositions, []);
  const [answers, setAnswers] = useState<string[]>(['', '', '']);
  const [wrote, setWrote] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await fn(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };

  const err = error && <div class="hint bad" role="alert">{error}</div>;

  if (step === 'welcome') return (
    <main class="lock">
      <h1>Καλώς ήρθατε</h1>
      <p class="lead">Τα στοιχεία σας κλειδώνονται σε αυτό το κινητό. Κανείς άλλος δεν μπορεί να τα διαβάσει, ούτε το Supabase.</p>
      <button class="btn wide" onClick={() => setStep('words')}>Νέα αρχή</button>
      <button class="btn ghost wide" onClick={() => setStep('restore')}>Έχω ήδη αντίγραφο</button>
    </main>
  );

  if (step === 'words') return (
    <main class="lock">
      <h1>Οι 12 λέξεις σας</h1>
      <p class="lead">Γράψτε τις σε χαρτί, με τη σειρά. Είναι το μόνο κλειδί αν χαθεί ή αλλάξει το κινητό. Μην τις φωτογραφίσετε και μην τις στείλετε σε κανέναν.</p>
      <ol class="words">{words.map((w, i) => <li key={i}>{w}</li>)}</ol>
      <label class="check"><input type="checkbox" checked={wrote} onChange={(e) => setWrote(e.currentTarget.checked)} /> Τις έγραψα σε χαρτί</label>
      <button class="btn wide" disabled={!wrote} onClick={() => setStep('confirm')}>Συνέχεια</button>
    </main>
  );

  if (step === 'confirm') {
    const ok = positions.every((p, i) => normalizePhrase(answers[i]) === words[p - 1]);
    return (
      <main class="lock">
        <h1>Έλεγχος</h1>
        <p class="lead">Γράψτε τις λέξεις από το χαρτί σας.</p>
        {positions.map((p, i) => (
          <label class="field" key={p}>Λέξη {p}
            <input autocapitalize="none" autocomplete="off" spellcheck={false} value={answers[i]}
              onInput={(e) => { const a = [...answers]; a[i] = e.currentTarget.value; setAnswers(a); }} />
          </label>
        ))}
        {err}
        <button class="btn wide" disabled={!ok || busy} onClick={() => run(async () => {
          await vault.create(phrase);
          await requestPersistence();
          setStep((await passkeySupported()) ? 'faceid' : 'cloud');
        })}>{busy ? 'Κλείδωμα…' : 'Δημιουργία'}</button>
        <button class="btn ghost wide" disabled={busy} onClick={() => setStep('words')}>Πίσω στις λέξεις</button>
      </main>
    );
  }

  if (step === 'faceid') return (
    <main class="lock">
      <h1>Face ID</h1>
      <p class="lead">Ανοίγετε την εφαρμογή με το πρόσωπό σας αντί για τις 12 λέξεις. Οι λέξεις μένουν για ανάγκη.</p>
      {err}
      <button class="btn wide" disabled={busy} onClick={() => run(async () => { await vault.enablePasskey(); setStep('cloud'); })}>
        Ενεργοποίηση Face ID</button>
      <button class="btn ghost wide" disabled={busy} onClick={() => setStep('cloud')}>Όχι τώρα</button>
    </main>
  );

  if (step === 'cloud') return (
    <main class="lock">
      <h1>Αυτόματο αντίγραφο</h1>
      <p class="lead">Συνδεθείτε με τον λογαριασμό που έχετε στο app.terrahomes. Μετά από κάθε αλλαγή ανεβαίνει κλειδωμένο αντίγραφο στο Supabase σας, ώστε να μη χαθεί τίποτα αν σβηστεί η εφαρμογή.</p>
      <SignInForm onSignedIn={async () => { await vault.syncNow(); onDone(); }} />
      <button class="btn ghost wide" onClick={onDone}>Αργότερα</button>
    </main>
  );

  if (step === 'restore') return (
    <main class="lock">
      <h1>Επαναφορά</h1>
      <p class="lead">Από πού να φέρω τα δεδομένα σας;</p>
      <button class="btn wide" onClick={() => setStep('restore-cloud')}>Από το Supabase</button>
      <button class="btn ghost wide" onClick={() => setStep('restore-file')}>Από αρχείο αντιγράφου</button>
      <button class="btn ghost wide" onClick={() => setStep('welcome')}>Πίσω</button>
    </main>
  );

  if (step === 'restore-cloud') return (
    <main class="lock">
      <h1>Επαναφορά από Supabase</h1>
      <p class="lead">Συνδεθείτε. Μετά θα ξεκλειδώσετε με τις 12 λέξεις σας.</p>
      {err}
      <SignInForm onSignedIn={() => run(async () => { await vault.restoreFromRemote(); await requestPersistence(); onDone(); })} />
      <button class="btn ghost wide" disabled={busy} onClick={() => setStep('restore')}>Πίσω</button>
    </main>
  );

  return <RestoreFile onBack={() => setStep('restore')} onDone={onDone} />;
}

export function RestoreFile({ onBack, onDone, replacing = false }: { onBack: () => void; onDone: () => void; replacing?: boolean }) {
  const vault = useVault();
  const [file, setFile] = useState<BackupFile | null>(null);
  const [words, setWords] = useState('');
  const [sure, setSure] = useState(!replacing);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const pick = async (f: File | undefined) => {
    setError(''); setFile(null);
    if (!f) return;
    try { setFile(JSON.parse(await f.text()) as BackupFile); } catch { setError('Το αρχείο δεν είναι αντίγραφο της εφαρμογής.'); }
  };

  return (
    <main class={replacing ? 'main' : 'lock'}>
      <h1>Επαναφορά από αρχείο</h1>
      {replacing && <div class="hint warn">Τα τωρινά δεδομένα θα αντικατασταθούν από τα δεδομένα του αρχείου. Η αλλαγή καταγράφεται ως νέα έκδοση.</div>}
      <label class="field">Αρχείο
        <input type="file" accept=".json,application/json" onChange={(e) => pick(e.currentTarget.files?.[0])} />
      </label>
      {file && <p class="lead">Αρχείο της {new Date(file.createdAt).toLocaleString('el-GR', { timeZone: 'Europe/Athens' })}</p>}
      <label class="field">Οι 12 λέξεις του αρχείου
        <textarea rows={3} autocapitalize="none" autocomplete="off" spellcheck={false} value={words} onInput={(e) => setWords(e.currentTarget.value)} />
      </label>
      {replacing && <label class="check"><input type="checkbox" checked={sure} onChange={(e) => setSure(e.currentTarget.checked)} /> Κατάλαβα ότι αντικαθίστανται τα τωρινά δεδομένα</label>}
      {error && <div class="hint bad" role="alert">{error}</div>}
      <button class="btn wide" disabled={!file || !words.trim() || !sure || busy} onClick={async () => {
        setBusy(true); setError('');
        try { await vault.restoreFromFile(file!, words); await requestPersistence(); onDone(); }
        catch (e) { setError(errorText(e)); } finally { setBusy(false); }
      }}>{busy ? 'Έλεγχος…' : 'Επαναφορά'}</button>
      <button class="btn ghost wide" disabled={busy} onClick={onBack}>Πίσω</button>
    </main>
  );
}

