import contextlib
import json
from pathlib import Path
import shutil
import sqlite3
import subprocess
import tempfile
import unittest
from uuid import uuid4

from tools.recovery import Source, FIELDS, create, verify, encrypt


class Fixture(Source):
    """A deliberately small source, including an old auto-assignment and deleted response."""
    def __init__(self):
        super().__init__("https://trial.example.org")
        self.closed = False
        self.grant = dict(exportId=str(uuid4()), installationId=uuid4().hex, token="local")
        self.rows = {table: [] for table in FIELDS}
        org, project, form, version, response = [str(uuid4()) for _ in range(5)]
        self.rows["orgs"] = [dict(id=org, name="Workspace")]
        self.rows["projects"] = [dict(id=project,org=org,name="Team")]
        config = json.dumps({"autoAssign": "owner"})
        self.rows["forms"] = [dict(id=form, project=project, public="public", name="Form",
                                  draft=config, rev=2, status="active", version=version, created=1)]
        self.rows["versions"] = [dict(id=version, form=form, config=config, created=1)]
        self.rows["submissions"] = [dict(id=response, project=project, form=form, version=version,
            test=0, payload='{"message":"Hello"}',created=2,status="new",unread=1,assignee="owner",
            rev=1,deleted=3,purge_after=8640000000000,tags="[]")]
        self.rows["user"] = [dict(id="owner", name="Example", email="test@example.org")]
        self.rows["members"] = [dict(user="owner", project=project, role="owner")]

    def call(self, path, body=None):
        if path == "kit/end":
            self.closed = True
        if path == "settings/kit/start":
            return self.grant
        if path == "kit/manifest":
            return dict(schemaVersion=10,applicationVersion="0.1.0",started=1000,
                        exportId=self.grant["exportId"],installationId=self.grant["installationId"],counts={k:len(v) for k,v in self.rows.items()})
        if path.startswith("kit/page"):
            rows = self.rows[path.split("/")[2].split("?")[0]]
            return dict(exportId=self.grant["exportId"],items=[dict(r,cursor=1) for r in rows])
        return {}


class Recovery(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name)
        self.source = Fixture()

    def test_reject_extra_secret_and_unfreeze(self):
        self.source.rows["user"][0]["password"] = "forbidden"
        with self.assertRaises(ValueError):
            self.source.snapshot(self.folder, "test", "")
        self.assertTrue(self.source.closed)

    @unittest.skipUnless(shutil.which("age") and shutil.which("age-keygen"), "Requires age v1.4.0")
    def test_encrypted_round_trip(self):
        f = self.folder
        key, wrong, kit, db = [f / name for name in ("key", "wrong", "backup.age", "restored.sqlite")]
        for identity in (key, wrong):
            subprocess.run(["age-keygen", "-o", str(identity)], check=True, capture_output=True)
        create(self.source, "test", "", kit, key)
        self.assertTrue(self.source.closed)
        verify(kit, key, f, db)
        with contextlib.closing(sqlite3.connect(db)) as con:
            self.assertEqual(con.execute("SELECT status FROM forms").fetchone(), ("paused",))
            self.assertEqual(con.execute("SELECT deleted,test FROM submissions").fetchone(), (3,0))
            self.assertEqual(con.execute("SELECT count(*) FROM events").fetchone(), (0,))
            self.assertEqual(con.execute("SELECT count(*) FROM user").fetchone(), (0,))
            self.assertEqual(con.execute("SELECT maintenance FROM installation").fetchone(), (1,))
        with self.assertRaises(FileExistsError):
            verify(kit, key, f, db)
        with self.assertRaises(ValueError):
            verify(kit, wrong, f)
        self.source.snapshot(f, "test", "")
        (f/"orgs.jsonl").write_text("{}\n", encoding="utf8")
        encrypt(f, key, f/"corrupt.age")
        with self.assertRaises(ValueError):
            verify(f/"corrupt.age", key, f)
