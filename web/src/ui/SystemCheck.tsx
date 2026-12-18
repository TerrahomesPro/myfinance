// Έλεγχος συστήματος: δείχνει στον χρήστη, πάνω στο δικό του iPhone, ότι ο πυρήνας και η βάση
// λειτουργούν και ποιες δυνατότητες (αποθήκευση, Face ID μέσω passkey) υπάρχουν στη συσκευή.
import { useEffect, useState } from 'preact/hooks';
import { bp, formatShare, split, vatFromTotal, DepositLedger, localDate } from '../core';
import { countObjects, openFreshDatabase } from '../data/database';

type Check = { label: string; state: 'ok' | 'bad' | 'warn' | 'wait'; detail: string };

function coreChecks(): Check[] {
  const out: Check[] = [];
  const t = (label: string, f: () => boolean) => {
    try { const r = f(); out.push({ label, state: r ? 'ok' : 'bad', detail: r ? 'Σωστό' : 'Λάθος αποτέλεσμα' }); }
    catch (e) { out.push({ label, state: 'bad', detail: (e as Error).message }); }
  };
  t('Μοιρασιά 8.000 € με 60%', () => {
    const s = split(800000n, bp(6000));
    return formatShare(bp(6000), s.agentGross) === '60% · 4.800,00 €' && s.office === 320000n;
  });
  t('ΦΠΑ από σύνολο 1.240 €', () => vatFromTotal(124000n).net === 100000n);
  t('Προκαταβολή: επιστροφή μεγαλύτερη από το υπόλοιπο απορρίπτεται', () => {
    const l = new DepositLedger('buyer');
    l.apply({ id: 'a', kind: 'receipt', amount: 100000n, date: localDate('2026-12-18') }, 'active', null);
    try { l.validate({ id: 'b', kind: 'refundForSeller', amount: 100001n, date: localDate('2026-12-18') }, 'active', null); return false; }
    catch { return true; }
  });
  return out;
}

export function SystemCheck() {
  const [checks, setChecks] = useState<Check[]>(coreChecks());
  useEffect(() => {
    const add = (c: Check) => setChecks((xs) => [...xs, c]);
    (async () => {
      try {
        const db = await openFreshDatabase();
        const n = countObjects(db);
        db.close();
        add({ label: 'Βάση SQLite με το σχήμα v001', state: n.table === 26 && n.trigger === 15 ? 'ok' : 'bad',
              detail: `${n.table ?? 0} πίνακες, ${n.trigger ?? 0} triggers, ${n.view ?? 0} views` });
      } catch (e) { add({ label: 'Βάση SQLite με το σχήμα v001', state: 'bad', detail: (e as Error).message }); }

      const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
      add({ label: 'Ανοιγμένη από την οθόνη Αφετηρίας', state: standalone ? 'ok' : 'warn',
            detail: standalone ? 'Ναι' : 'Όχι ακόμα: Κοινοποίηση › Προσθήκη στην οθόνη Αφετηρίας' });

      if (navigator.storage && 'persist' in navigator.storage) {
        const persisted = await navigator.storage.persisted();
        add({ label: 'Μόνιμη αποθήκευση', state: persisted ? 'ok' : 'warn',
              detail: persisted ? 'Εγκρίθηκε' : 'Θα ζητηθεί στη Φάση 5 (ανοίγοντας από την οθόνη Αφετηρίας)' });
      } else add({ label: 'Μόνιμη αποθήκευση', state: 'bad', detail: 'Δεν υποστηρίζεται' });

      try {
        const root = await navigator.storage.getDirectory();
        add({ label: 'Χώρος αρχείων συσκευής (OPFS)', state: root ? 'ok' : 'bad', detail: 'Διαθέσιμος' });
      } catch { add({ label: 'Χώρος αρχείων συσκευής (OPFS)', state: 'bad', detail: 'Μη διαθέσιμος' }); }

      add({ label: 'Κρυπτογράφηση (WebCrypto)', state: crypto?.subtle ? 'ok' : 'bad', detail: crypto?.subtle ? 'Διαθέσιμη' : 'Μη διαθέσιμη' });

      const pkc = (window as { PublicKeyCredential?: { getClientCapabilities?: () => Promise<Record<string, boolean>>;
        isUserVerifyingPlatformAuthenticatorAvailable?: () => Promise<boolean> } }).PublicKeyCredential;
      if (pkc?.isUserVerifyingPlatformAuthenticatorAvailable) {
        const uv = await pkc.isUserVerifyingPlatformAuthenticatorAvailable();
        let prf: boolean | undefined;
        try { prf = (await pkc.getClientCapabilities?.())?.['extension:prf']; } catch { prf = undefined; }
        add({ label: 'Face ID μέσω passkey', state: uv ? (prf === false ? 'warn' : 'ok') : 'bad',
              detail: uv ? (prf === true ? 'Διαθέσιμο, με κλειδί κρυπτογράφησης (PRF)' : prf === false ? 'Διαθέσιμο, χωρίς PRF: θα χρειάζεται φράση' : 'Διαθέσιμο (το PRF ελέγχεται στη Φάση 5)') : 'Μη διαθέσιμο' });
      } else add({ label: 'Face ID μέσω passkey', state: 'bad', detail: 'Δεν υποστηρίζεται από τον browser' });
    })();
  }, []);

  const bad = checks.filter((c) => c.state === 'bad').length;
  return (
    <div class="card" aria-live="polite">
      <div class="lbl">Έλεγχος συστήματος</div>
      {checks.map((c) => (
        <div class="row" key={c.label}>
          <div><div>{c.label}</div><div class="lbl" style="text-transform:none">{c.detail}</div></div>
          <span class={c.state}>{c.state === 'ok' ? '✓' : c.state === 'warn' ? '!' : c.state === 'bad' ? '✗' : '…'}</span>
        </div>
      ))}
      <div class="row"><span>Αποτέλεσμα</span><span class={bad ? 'bad' : 'ok'}>{bad ? (bad === 1 ? '1 πρόβλημα' : `${bad} προβλήματα`) : 'Όλα εντάξει'}</span></div>
    </div>
  );
}
