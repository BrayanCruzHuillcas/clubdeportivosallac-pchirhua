#!/usr/bin/env python3
"""Recover institutional data into a NEW directory. Never overwrites an existing DB."""
import argparse, hashlib, json, pathlib, shutil, sqlite3
p=argparse.ArgumentParser()
p.add_argument("snapshot",type=pathlib.Path,help="Dated Drive backup directory")
p.add_argument("documents",type=pathlib.Path,help="Comprobantes - Sallac directory")
p.add_argument("destination",type=pathlib.Path,help="NEW output directory")
a=p.parse_args()
import re
m=json.loads((a.snapshot/"manifiesto.json").read_text(encoding="utf-8"))
dbfile=a.snapshot/"base-de-datos.json"
db=json.loads(dbfile.read_text(encoding="utf-8"))
assert db.get("format")=="sallac-logical-backup" and db["job_id"]==m["id"],"Invalid or mismatched backup"
files=m["files"]
for f in files:
    assert pathlib.Path(f["name"]).name==f["name"],"Unsafe filename"
    source=(a.documents if f["kind"]=="document" else a.snapshot)/f["name"]
    assert source.is_file() and source.stat().st_size==f["size"],f"Missing/incomplete {f['name']}"
    if f.get("sha256"):
        assert hashlib.sha256(source.read_bytes()).hexdigest()==f["sha256"],f"SHA-256 mismatch {f['name']}"
    if f.get("etag") and re.fullmatch(r"[a-fA-F0-9]{32}",f["etag"]):
        assert hashlib.md5(source.read_bytes()).hexdigest()==f["etag"].lower(),f"MD5 mismatch {f['name']}"
assert not a.destination.exists(),"Destination already exists; choose a new directory"
a.destination.mkdir(mode=0o700,parents=True)
sql=sqlite3.connect(a.destination/"club.sqlite")
for migration in sorted((pathlib.Path(__file__).resolve().parent.parent/"drizzle").glob("*.sql")):
    sql.executescript(migration.read_text().replace("--> statement-breakpoint",""))
tables={
    "records":("id","module","data","created_at","updated_at","version","archived"),
    "audit":("id","actor","action","module","record_id","before_data","after_data","created_at"),
    "grants":("email","modules","created_at"),
    "club_admin":("singleton","user_id","email","created_at")
}
with sql:
    for t,columns in tables.items():
        sql.executemany(f"INSERT INTO {t} ({','.join(columns)}) VALUES ({','.join('?' for _ in columns)})",([r[k] for k in columns] for r in db["tables"][t]))
assert sql.execute("PRAGMA integrity_check").fetchone()[0]=="ok"
sql.close()
docs=a.destination/"bucket"/"docs";docs.mkdir(parents=True,mode=0o700)
for f in files:
    if f["kind"]=="document":
        assert re.fullmatch(r"docs/[a-f0-9-]{36}",f["key"]),"Unsafe storage key"
        shutil.copyfile(a.documents/f["name"],docs/f["key"].split("/")[1])
        (docs/f["key"].split("/")[1]).chmod(0o600)
(a.destination/"club.sqlite").chmod(0o600)
(a.destination/"RESTORE-NOTES.txt").write_text("Verified logical database. Authentication credentials and temporary sessions were not exported. Re-enroll private keys. If moving to standalone, map the saved admin identity to the independent local owner before starting.\n")
print("Verified backup restored into a new directory:",a.destination)
