import { render } from 'preact';
import { registerSW } from 'virtual:pwa-register';
import { App } from './ui/App';
import './ui/styles.css';

render(<App />, document.getElementById('app')!);

// Ο service worker κρατά την εφαρμογή offline. Νέα έκδοση εφαρμόζεται όταν ο χρήστης το επιβεβαιώσει.
const updateSW = registerSW({
  onNeedRefresh() {
    if (confirm('Υπάρχει νέα έκδοση της εφαρμογής. Να ενημερωθεί τώρα;')) void updateSW(true);
  },
});
