"""Παράγει το web/src/data/schema-v001.sql από το DATABASE_BLUEPRINT.md (D-021).
Αφαιρεί μόνο τα PRAGMA του SQLCipher και του WAL, που δεν ισχύουν στη βάση μνήμης της web εφαρμογής.
Χρήση: python3 -I tools/web_schema.py docs/DATABASE_BLUEPRINT.md web/src/data/schema-v001.sql [--check]"""
import subprocess, sys, tempfile, os

src, out = sys.argv[1], sys.argv[2]
check = '--check' in sys.argv
here = os.path.dirname(os.path.abspath(__file__))
with tempfile.TemporaryDirectory() as td:
    raw = os.path.join(td, 's.sql')
    subprocess.run([sys.executable, '-I', os.path.join(here, 'extract_schema.py'), src, raw], check=True, stdout=subprocess.DEVNULL)
    lines = open(raw, encoding='utf-8').read().split('\n')
DROP = ('PRAGMA key', 'PRAGMA cipher_', 'PRAGMA journal_mode', 'PRAGMA synchronous')
text = '-- ΠΑΡΑΓΟΜΕΝΟ ΑΡΧΕΙΟ από docs/DATABASE_BLUEPRINT.md με tools/web_schema.py. Μην το αλλάζετε με το χέρι.\n' + \
       '\n'.join(l for l in lines if not l.startswith(DROP))
if check:
    cur = open(out, encoding='utf-8').read()
    if cur != text:
        print('Το web/src/data/schema-v001.sql διαφέρει από το DATABASE_BLUEPRINT.md. Τρέξτε το tools/web_schema.py.'); sys.exit(1)
    print('schema OK')
else:
    open(out, 'w', encoding='utf-8').write(text)
    print('γράφτηκε', out)
