// ui/Settings — ασφάλεια και αντίγραφα: κατάσταση αντιγράφου, Supabase, αρχείο, Face ID, κλείδωμα.
import { useEffect, useState } from 'preact/hooks';
import type { SyncState } from '../data/vault';
import { passkeySupported } from '../security/passkey';
import { errorText, formatWhen, remote, saveBackupFile, useVault } from './vaultState';
import { SignInForm } from './SignInForm';
import { RestoreFile } from './Setup';

function syncText(s: SyncState): { text: string; cls: string } {
  switch (s.kind) {
    case 'off': return { text: 'Ανενεργό (δεν έχετε συνδεθεί)', cls: 'warn' };
    case 'synced': return { text: `Ενημερωμένο · ${formatWhen(s.at)}`, cls: 'ok' };
    case 'pending': return { text: 'Εκκρεμεί (χωρίς δίκτυο)', cls: 'warn' };
    case 'conflict': return { text: 'Υπάρχει νεότερο αντίγραφο από άλλη συσκευή', cls: 'bad' };
    case 'remote-exists': return { text: 'Υπάρχει ήδη αντίγραφο στο Supabase', cls: 'bad' };
    case 'error': return { text: `Σφάλμα: ${s.message}`, cls: 'bad' };
  }
}

export function Settings({ onBack }: { onBack: () => void }) {
  const vault = useVault();
  const [email, setEmail] = useState<string | null>(null);
  const [canPasskey, setCanPasskey] = useState(false);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [view, setView] = useState<'main' | 'signin' | 'file' | 'pull'>('main');
  const [pullSure, setPullSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; cls: string } | null>(null);

  const refresh = async () => setEmail(await remote.signedInEmail());
  useEffect(() => {
    void refresh();
    void passkeySupported().then(setCanPasskey);
    void navigator.storage?.persisted?.().then(setPersisted);
  }, []);

  const run = async (fn: () => Promise<string | void>) => {
    setBusy(true); setMsg(null);
    try { const t = await fn(); if (t) setMsg({ text: t, cls: 'ok' }); }
    catch (e) { setMsg({ text: errorText(e), cls: 'bad' }); }
    finally { setBusy(false); }
  };

  if (view === 'signin') return (
    <main class="main">
      <h1>Σύνδεση στο Supabase</h1>
      <div class="hint">Με τον λογαριασμό του app.terrahomes. Ανεβαίνουν μόνο κλειδωμένα δεδομένα.</div>
      <SignInForm onSignedIn={async () => { await refresh(); await vault.syncNow(); setView('main'); }} />
      <button class="btn ghost wide" onClick={() => setView('main')}>Πίσω</button>
    </main>
  );

  if (view === 'file') return <RestoreFile replacing onBack={() => setView('main')} onDone={() => { setView('main'); setMsg({ text: 'Η επαναφορά ολοκληρώθηκε.', cls: 'ok' }); }} />;

  if (view === 'pull') return (
    <main class="main">
      <h1>Φέρε το αντίγραφο του Supabase</h1>
      <div class="hint warn">Τα δεδομένα αυτού του κινητού θα αντικατασταθούν από το νεότερο αντίγραφο του Supabase. Αλλαγές που έγιναν μόνο εδώ και δεν ανέβηκαν θα χαθούν. Αν δεν είστε σίγουροι, πατήστε πρώτα «Αποθήκευση σε αρχείο».</div>
      <label class="check"><input type="checkbox" checked={pullSure} onChange={(e) => setPullSure(e.currentTarget.checked)} /> Κατάλαβα, να αντικατασταθούν</label>
      {msg && <div class={`hint ${msg.cls}`} role="status">{msg.text}</div>}
      <button class="btn wide" disabled={!pullSure || busy} onClick={() => run(async () => { await vault.restoreFromRemote(); })}>
        {busy ? 'Λήψη…' : 'Αντικατάσταση και κλείδωμα'}</button>
      <button class="btn ghost wide" disabled={busy} onClick={() => { setPullSure(false); setView('main'); }}>Ακύρωση</button>
    </main>
  );

  const s = syncText(vault.sync);
  const needsChoice = vault.sync.kind === 'conflict' || vault.sync.kind === 'remote-exists';

  return (
    <main class="main">
      <div><button class="link" onClick={onBack}>‹ Αρχική</button><h1>Ασφάλεια και αντίγραφα</h1></div>

      <div class="card">
        <div class="lbl">Αυτόματο αντίγραφο στο Supabase</div>
        <div class="row"><span>Κατάσταση</span><span class={s.cls}>{s.text}</span></div>
        <div class="row"><span>Λογαριασμός</span><span>{email ?? '—'}</span></div>
        <div class="row"><span>Έκδοση στο κινητό</span><span>{vault.localSeq}</span></div>
        {needsChoice && <div class="hint warn">Δεν έγραψα τίποτα από πάνω. Αν τα σωστά δεδομένα είναι στο Supabase, πατήστε «Φέρε το αντίγραφο του Supabase».</div>}
        <div class="actions">
          {email ? <>
            <button class="btn" disabled={busy} onClick={() => run(async () => {
              const r = await vault.syncNow();
              return r.kind === 'synced' ? 'Το αντίγραφο ανέβηκε.' : undefined;
            })}>Αντίγραφο τώρα</button>
            {needsChoice && <button class="btn ghost" onClick={() => setView('pull')}>Φέρε το αντίγραφο του Supabase</button>}
            <button class="btn ghost" disabled={busy} onClick={() => run(async () => { await remote.signOut(); await refresh(); await vault.syncNow(); })}>Αποσύνδεση</button>
          </> : <button class="btn" onClick={() => setView('signin')}>Σύνδεση</button>}
        </div>
      </div>

      <div class="card">
        <div class="lbl">Αρχείο αντιγράφου</div>
        <div class="row"><span>Τελευταίο αρχείο</span><span>{formatWhen(vault.lastBackupFileAt)}</span></div>
        <div class="hint">Αποθηκεύστε το στα Αρχεία ή στείλτε το στον υπολογιστή σας. Ανοίγει μόνο με τις 12 λέξεις.</div>
        <div class="actions">
          <button class="btn" disabled={busy} onClick={() => run(async () => {
            const file = await vault.exportBackupFile();
            const r = await saveBackupFile(JSON.stringify(file));
            if (r === 'cancelled') return 'Ακυρώθηκε.';
            await vault.markBackupFileSaved(file.createdAt);
            return 'Το αρχείο αποθηκεύτηκε.';
          })}>Αποθήκευση σε αρχείο</button>
          <button class="btn ghost" onClick={() => setView('file')}>Επαναφορά από αρχείο</button>
        </div>
      </div>

      <div class="card">
        <div class="lbl">Ξεκλείδωμα</div>
        <div class="row"><span>Face ID</span><span class={vault.hasPasskey ? 'ok' : 'warn'}>{vault.hasPasskey ? 'Ενεργό' : 'Ανενεργό'}</span></div>
        <div class="row"><span>Αυτόματο κλείδωμα</span><span>μετά από 2 λεπτά</span></div>
        <div class="row"><span>Μόνιμη αποθήκευση</span><span class={persisted ? 'ok' : 'warn'}>{persisted === null ? '—' : persisted ? 'Εγκρίθηκε' : 'Όχι ακόμα'}</span></div>
        <div class="actions">
          {canPasskey && !vault.hasPasskey && <button class="btn" disabled={busy} onClick={() => run(async () => { await vault.enablePasskey(); return 'Το Face ID ενεργοποιήθηκε.'; })}>Ενεργοποίηση Face ID</button>}
          {vault.hasPasskey && <button class="btn ghost" disabled={busy} onClick={() => run(async () => {
            if (!confirm('Να απενεργοποιηθεί το Face ID; Θα ξεκλειδώνετε μόνο με τις 12 λέξεις.')) return;
            await vault.disablePasskey(); return 'Το Face ID απενεργοποιήθηκε.';
          })}>Απενεργοποίηση Face ID</button>}
          <button class="btn ghost" onClick={() => vault.lock()}>Κλείδωμα τώρα</button>
        </div>
      </div>

      {msg && <div class={`hint ${msg.cls}`} role="status">{msg.text}</div>}
    </main>
  );
}
