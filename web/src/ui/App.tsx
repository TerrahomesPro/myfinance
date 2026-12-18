// Εφαρμογή: πρώτη ρύθμιση, κλείδωμα (Face ID / 12 λέξεις), 5 κύριες οθόνες, ασφάλεια και αντίγραφα.
// Δεν εμφανίζει ψεύτικα ποσά: όπου δεν υπάρχουν ακόμα δεδομένα δείχνει κενή κατάσταση.
import { useEffect, useState } from 'preact/hooks';
import { IconAssistant, IconDeals, IconHome, IconPerson, IconReports } from './icons';
import { SystemCheck } from './SystemCheck';
import { Setup } from './Setup';
import { Lock } from './Lock';
import { Settings } from './Settings';
import { useVault } from './vaultState';

/** Αυτόματο κλείδωμα μετά από 2 λεπτά χωρίς άγγιγμα ή 2 λεπτά στο παρασκήνιο. */
export const AUTO_LOCK_MS = 2 * 60_000;

type Tab = 'home' | 'personal' | 'deals' | 'reports' | 'ai';
const TABS: { id: Tab; label: string; Icon: () => preact.JSX.Element }[] = [
  { id: 'home', label: 'Αρχική', Icon: IconHome },
  { id: 'personal', label: 'Προσωπικά', Icon: IconPerson },
  { id: 'deals', label: 'TerraHomes', Icon: IconDeals },
  { id: 'reports', label: 'Αναφορές', Icon: IconReports },
  { id: 'ai', label: 'Βοηθός', Icon: IconAssistant },
];

function Screen({ title, hint, empty, phase }: { title: string; hint: string; empty: string; phase: string }) {
  return (
    <>
      <h1>{title}</h1>
      <div class="hint">{hint}</div>
      <div class="card"><div class="empty">{empty}<br /><span class="lbl" style="text-transform:none">{phase}</span></div></div>
    </>
  );
}

export function App() {
  const vault = useVault();
  const [ready, setReady] = useState(false);
  const [inSetup, setInSetup] = useState(false);
  const [tab, setTab] = useState<Tab>('home');
  const [settings, setSettings] = useState(false);
  const [fatal, setFatal] = useState('');

  useEffect(() => {
    vault.init().then((st) => { setInSetup(st === 'empty'); setReady(true); })
      .catch((e) => setFatal((e as Error).message));
  }, []);

  // Αυτόματο κλείδωμα
  const unlocked = vault.status === 'unlocked';
  useEffect(() => {
    if (!unlocked || inSetup) return;
    let last = Date.now();
    let hiddenAt: number | null = null;
    const touch = () => { last = Date.now(); };
    const onVis = () => {
      if (document.visibilityState === 'hidden') hiddenAt = Date.now();
      else if (hiddenAt !== null && Date.now() - hiddenAt >= AUTO_LOCK_MS) vault.lock();
      else hiddenAt = null;
    };
    const timer = setInterval(() => { if (Date.now() - last >= AUTO_LOCK_MS) vault.lock(); }, 5_000);
    const evs = ['pointerdown', 'keydown', 'scroll', 'touchstart'] as const;
    evs.forEach((e) => addEventListener(e, touch, { passive: true, capture: true }));
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(timer);
      evs.forEach((e) => removeEventListener(e, touch, { capture: true }));
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [unlocked, inSetup]);

  if (fatal) return <main class="lock"><h1>Σφάλμα</h1><div class="hint bad">{fatal}</div></main>;
  if (!ready) return <main class="lock"><p class="lead">Φόρτωση…</p></main>;
  if (inSetup) return <Setup onDone={() => setInSetup(false)} />;
  if (vault.status === 'empty') return <main class="lock"><button class="btn wide" onClick={() => setInSetup(true)}>Ρύθμιση</button></main>;
  if (!unlocked) return <Lock />;
  if (settings) return <div class="app"><Settings onBack={() => setSettings(false)} /></div>;

  return (
    <div class="app">
      <main class="main">
        {tab === 'home' && (
          <>
            <div class="head"><div><div class="lbl">Σκελετός εφαρμογής</div><h1>Αρχική</h1></div>
              <button class="btn ghost small" onClick={() => setSettings(true)}>Ασφάλεια</button></div>
            {vault.sync.kind !== 'synced' && (
              <button class="hint warn left" onClick={() => setSettings(true)}>
                {vault.sync.kind === 'off' ? 'Το αυτόματο αντίγραφο δεν είναι ενεργό. Πατήστε για σύνδεση.'
                  : vault.sync.kind === 'pending' ? 'Το αντίγραφο θα ανέβει μόλις υπάρξει δίκτυο.'
                  : 'Το αντίγραφο χρειάζεται την προσοχή σας. Πατήστε εδώ.'}
              </button>
            )}
            <div class="hint">Εδώ θα βλέπετε μαζί προσωπικά και TerraHomes, χωρίς να ανακατεύονται.</div>
            <SystemCheck />
          </>
        )}
        {tab === 'personal' && <Screen title="Προσωπικά" hint="Έσοδα, έξοδα, προγραμματισμένα και δόσεις."
          empty="Δεν υπάρχουν κινήσεις ακόμα." phase="Έρχεται στη Φάση 6." />}
        {tab === 'deals' && <Screen title="TerraHomes" hint="Κάθε πώληση ή μίσθωση είναι μία καρτέλα, όσα πινακάκια κι αν έρθουν."
          empty="Δεν υπάρχουν συναλλαγές ακόμα." phase="Έρχεται στις Φάσεις 7–8." />}
        {tab === 'reports' && <Screen title="Αναφορές" hint="Μηνιαία κατάσταση γραφείου και agents."
          empty="Δεν υπάρχουν δεδομένα για αναφορά." phase="Έρχεται στη Φάση 9." />}
        {tab === 'ai' && <Screen title="Βοηθός" hint="Γράφετε ή υπαγορεύετε, ο βοηθός ετοιμάζει την κίνηση και περιμένει επιβεβαίωση."
          empty="Ο βοηθός δεν είναι ενεργός ακόμα." phase="Έρχεται στη Φάση 10." />}
      </main>
      <nav class="tabs" aria-label="Κύριες οθόνες">
        {TABS.map(({ id, label, Icon }) => (
          <button key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}>
            <Icon />{label}
          </button>
        ))}
      </nav>
    </div>
  );
}
