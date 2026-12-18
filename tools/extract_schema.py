import re, sqlite3, sys
src = open(sys.argv[1], encoding='utf-8').read()
blocks = re.findall(r"```sql\n(.*?)```", src, re.S)
sql = "\n".join(blocks)
con = sqlite3.connect(":memory:")
con.execute("PRAGMA foreign_keys=ON")
con.executescript(sql)
names = con.execute("select type,name from sqlite_master where name not like 'sqlite_%' order by type,name").fetchall()
from collections import Counter
print(Counter(t for t,_ in names))
open(sys.argv[2] if len(sys.argv)>2 else 'schema.sql','w',encoding='utf-8').write(sql)
