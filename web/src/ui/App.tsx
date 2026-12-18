// Σκελετός εφαρμογής (Φάση 4 web): κλείδωμα, 5 κύριες οθόνες, έλεγχος συστήματος.
// Δεν εμφανίζει ψεύτικα ποσά: όπου δεν υπάρχουν ακόμα δεδομένα δείχνει κενή κατάσταση.
import { useState } from 'preact/hooks';
import { IconAssistant, IconDeals, IconHome, IconPerson, IconReports } from './icons';
import { SystemCheck } from './SystemCheck';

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
  const [unlocked, setUnlocked] = useState(false);
  const [tab, setTab] = useState<Tab>('home');

  if (!unlocked) {
    return (
      <main class="lock">
        <h1>My Finance &amp; TerraHomes</h1>
        <p class="lbl" style="text-transform:none;font-size:15px;line-height:1.5">
          Δοκιμαστική έκδοση χωρίς δεδομένα. Το ξεκλείδωμα με Face ID προστίθεται στη Φάση 5.
        </p>
        <button class="btn" style="width:100%;max-width:360px" onClick={() => setUnlocked(true)}>Είσοδος</button>
      </main>
    );
  }

  return (
    <div class="app">
      <main class="main">
        {tab === 'home' && (
          <>
            <div><div class="lbl">Σκελετός εφαρμογής</div><h1>Αρχική</h1></div>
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
