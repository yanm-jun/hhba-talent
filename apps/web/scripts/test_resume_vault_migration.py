#!/usr/bin/env python3
"""Verify original-resume D1 schema migration preserves existing owner records."""
import sqlite3
from pathlib import Path

base = Path(__file__).resolve().parents[1] / "d1"
db = sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys=ON")
db.execute("CREATE TABLE hhba_auth_users(phone TEXT PRIMARY KEY)")
db.execute("INSERT INTO hhba_auth_users VALUES ('demo')")
db.executescript((base / "0007_private_resumes.sql").read_text())
docx = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
pdf = "application/pdf"
db.execute(
 "INSERT INTO hhba_candidate_resumes "
 "(id,phone,storage_key,filename,media_type,size_bytes,sha256,storage_consent_version,storage_consent_at,created_at) "
 "VALUES (?,?,?,?,?,?,?,?,?,?)",
 ("existing", "demo", "private/existing", "original.docx", docx, 5000,
  "a"*64, "private-resume-storage-v1", "now", "now")
)
db.commit()
db.executescript((base / "0104_private_resume_original_capacity.sql").read_text())
record = db.execute("SELECT id,filename,size_bytes FROM hhba_candidate_resumes").fetchone()
assert record == ("existing","original.docx",5000), record
def insert(record_id,media,size):
 db.execute(
  "INSERT INTO hhba_candidate_resumes "
  "(id,phone,storage_key,filename,media_type,size_bytes,sha256,storage_consent_version,storage_consent_at,created_at) "
  "VALUES (?,?,?,?,?,?,?,?,?,?)",
  (record_id,"demo","private/"+record_id,record_id+(".pdf" if media==pdf else ".docx"),
   media,size,record_id.ljust(64,"b"),"private-resume-storage-v1","now","now")
 )
insert("new-word",docx,12*1024*1024)
insert("new-pdf",pdf,64*1024*1024)
for record_id,media,size in [("bad-word",docx,12*1024*1024+1),("bad-pdf",pdf,64*1024*1024+1)]:
 try:
  insert(record_id,media,size)
 except sqlite3.IntegrityError:
  pass
 else:
  raise AssertionError("Schema incorrectly accepted over-limit "+record_id)
assert db.execute("SELECT COUNT(*) FROM hhba_candidate_resumes").fetchone()[0] == 3
print("Private resume D1 migration checked: old rows kept, 12/64 MiB accepted, oversize blocked.")
