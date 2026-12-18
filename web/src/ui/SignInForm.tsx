// ui/SignInForm — σύνδεση στο Supabase με τον λογαριασμό του app.terrahomes (email και κωδικός).
import { useState } from 'preact/hooks';
import { errorText, remote } from './vaultState';

export function SignInForm({ onSignedIn }: { onSignedIn: () => void | Promise<void> }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <form class="form" onSubmit={async (e) => {
      e.preventDefault();
      setBusy(true); setError('');
      try { await remote.signIn(email.trim(), password); setPassword(''); await onSignedIn(); }
      catch (err) { setError(errorText(err)); } finally { setBusy(false); }
    }}>
      <label class="field">Email
        <input type="email" autocomplete="username" autocapitalize="none" value={email} onInput={(e) => setEmail(e.currentTarget.value)} />
      </label>
      <label class="field">Κωδικός
        <input type="password" autocomplete="current-password" value={password} onInput={(e) => setPassword(e.currentTarget.value)} />
      </label>
      {error && <div class="hint bad" role="alert">{error}</div>}
      <button class="btn wide" type="submit" disabled={busy || !email || !password}>{busy ? 'Σύνδεση…' : 'Σύνδεση'}</button>
    </form>
  );
}
