// T-SEC-09 (web): στον οικονομικό πυρήνα απαγορεύονται πράξεις κινητής υποδιαστολής σε ποσά.
// Τα ποσά είναι bigint· εδώ ελέγχουμε ότι δεν εμφανίζονται parseFloat, toFixed, Math.round κ.λπ.
import { readdirSync, readFileSync } from 'node:fs';
const dir = new URL('../src/core/', import.meta.url);
const banned = /\b(parseFloat|toFixed|Math\.(round|floor|ceil)|Number\.parseFloat)\b/;
let bad = 0;
for (const f of readdirSync(dir)) {
  readFileSync(new URL(f, dir), 'utf8').split('\n').forEach((line, i) => {
    if (banned.test(line) && !line.trim().startsWith('//')) { console.log(`${f}:${i + 1}: ${line.trim()}`); bad++; }
  });
}
if (bad) { console.log('Βρέθηκε αριθμητική κινητής υποδιαστολής στον οικονομικό πυρήνα.'); process.exit(1); }
console.log('core: χωρίς float σε ποσά');
