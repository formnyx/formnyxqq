"""Create a portable, encrypted installation snapshot or reconstruct an isolated offline copy."""
import argparse
from contextlib import closing
from datetime import datetime, timezone
import getpass
import hashlib
from http.client import HTTPSConnection
from http.cookies import SimpleCookie
import json
import os
from pathlib import Path
import re
import shutil
import sqlite3
import subprocess
import sys
import tarfile
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit
from uuid import UUID

FIELDS = {
    "orgs": "id,name",
    "projects": "id,org,name",
    "forms": "id,project,public,name,draft,rev,status,version,created",
    "versions": "id,form,config,created",
    "submissions": "id,project,form,version,test,payload,created,status,unread,assignee,rev,deleted,purge_after,tags",
    "notes": "id,submission,user,body,created",
    "user": "id,name,email",
    "members": "project,user,role",
    "destinations": "id,project,channel,state,created,tested",
    "deliveries": "id,project,destination,submission,state,attempts,updated",
    "audit": "id,project,actor,action,target,created"
}
HISTORY = {"user", "members", "destinations", "deliveries", "audit"}
LIMIT = 1024**3
MAX_LINE = 1024**2
ROOT = Path(__file__).resolve().parent.parent


def require(ok, message="Invalid snapshot. Nothing was activated."):
    if not ok:
        raise ValueError(message)


def encode(value):
    return (json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False)+"\n").encode()


def unique(pairs):
    data = dict(pairs)
    require(len(data) == len(pairs))
    return data


def parse(raw):
    return json.loads(raw.decode("utf-8"), object_pairs_hook=unique)


def utc(ms=None):
    when = datetime.fromtimestamp(ms/1000, timezone.utc) if ms else datetime.now(timezone.utc)
    return when.isoformat()


def executable(name):
    path = shutil.which(name)
    require(path, "Install age v1.4.0 and its age-keygen command first.")
    return path


def age():
    path = executable("age")
    require(subprocess.check_output([path, "--version"]).strip() == b"v1.4.0",
            "Expected the tested age v1.4.0 CLI.")
    return path


class Source:
    def __init__(self, origin):
        url = urlsplit(origin)
        require(url.scheme == "https" and url.hostname and origin == "https://" + url.hostname
                and re.fullmatch(r"[a-z0-9.-]+", url.hostname), "Use the exact HTTPS origin.")
        self.origin = origin
        self.host = url.hostname
        self.cookie = ""
        self.token = ""

    def call(self, path, body=None):
        headers = {"User-Agent": "Formnyx-Recovery/0.1 (+https://github.com/formnyx/formnyx)",
                   "Accept": "application/json", "Content-Type": "application/json"}
        if path.startswith("kit/"):
            headers["Authorization"] = "Bearer " + self.token
        else:
            headers.update(Origin=self.origin, Cookie=self.cookie)
        with closing(HTTPSConnection(self.host, timeout=20)) as conn:
            conn.request("POST" if body is not None else "GET", "/api/v1/" + path,
                         body=encode(body) if body is not None else None, headers=headers)
            with conn.getresponse() as res:
                require(200 <= res.status < 300, f"Server returned HTTP {res.status} during {path.split('?')[0]}.")
                if path == "auth/login":
                    cookies = SimpleCookie()
                    for item in res.headers.get_all("Set-Cookie", []):
                        cookies.load(item)
                    self.cookie = "; ".join(k + "=" + v.value for k, v in cookies.items())
                    require(self.cookie, "Missing session.")
                raw = res.read(2*MAX_LINE+1)
                require(len(raw) <= 2*MAX_LINE)
                return parse(raw)

    def snapshot(self, directory, email, password):
        self.call("auth/login", {"email": email, "password": password})
        try:
            grant = self.call("settings/kit/start", {"confirm": "Pause intake for backup"})
            self.token = grant["token"]
            try:
                metadata = self.call("kit/manifest")
                require(metadata["exportId"] == grant["exportId"] and metadata["schemaVersion"] in (8, 9, 10))
                files = {}
                total = 0
                for name in FIELDS:
                    tally = cursor = 0
                    digest = hashlib.sha256()
                    file = directory / (name + ".jsonl")
                    with file.open("xb") as output:
                        while tally < metadata["counts"][name]:
                            page = self.call("kit/page/" + name + "?after=" + str(cursor))
                            require(page["exportId"] == grant["exportId"] and 0 < len(page["items"]) <= 5)
                            for row in page["items"]:
                                n = row.pop("cursor")
                                require(type(n) is int and n > cursor)
                                cursor = n
                                validate(name, row)
                                raw = encode(row)
                                total += len(raw)
                                require(len(raw) <= MAX_LINE and total <= LIMIT, "Snapshot exceeds this tool's size limit.")
                                output.write(raw)
                                digest.update(raw)
                                tally += 1
                    require(tally == metadata["counts"][name])
                    files[file.name] = {"bytes": file.stat().st_size, "recordCount": tally, "sha256": digest.hexdigest()}
                require(self.call("kit/manifest") == metadata, "Snapshot expired or changed.")
                manifest = dict(formatVersion=1, scope="installation", source=self.origin,
                                applicationVersion=metadata["applicationVersion"], schemaVersion=metadata["schemaVersion"],
                                exportId=grant["exportId"], installationId=metadata["installationId"],
                                freezeStartedAt=utc(metadata["started"]), completedAt=utc(),
                                omissions=["credentials", "sessions", "invitations", "tokens", "provider secrets",
                                           "deduplication keys", "pending jobs", "attachments"], files=files)
                (directory / "manifest.json").write_bytes(encode(manifest))
            finally:
                self.call("kit/end", {})
                self.token = ""
        finally:
            self.call("auth/logout", {})


def validate(name, row):
    require(type(row) is dict and set(row) == set(FIELDS[name].split(",")))
    require(all(v is None or type(v) in (str, int) for v in row.values()))
    if name in ("orgs", "projects", "forms", "versions", "submissions", "notes", "destinations"):
        require(str(UUID(row["id"])) == row["id"])
    if name in ("forms", "versions", "submissions"):
        text = row[{"forms": "draft", "versions": "config", "submissions": "payload"}[name]]
        require(isinstance(parse(text.encode()), dict))
    if name == "submissions":
        require(isinstance(parse(row["tags"].encode()), list) and row["test"] in (0, 1))
        require((row["deleted"] is None) == (row["purge_after"] is None))
    if name == "members":
        require(row["role"] in ("owner", "manager", "operator", "viewer"))


def encrypt(directory, identity, output):
    recipient = subprocess.check_output([executable("age-keygen"), "-y", str(identity)]).decode().strip()
    require(re.fullmatch(r"age1[a-z0-9]+", recipient), "Use one native age identity.")
    with output.open("xb") as out, subprocess.Popen([age(), "-r", recipient],
                                                   stdin=subprocess.PIPE, stdout=out) as process:
        with process.stdin as pipe, tarfile.open(fileobj=pipe, mode="w|", format=tarfile.USTAR_FORMAT) as archive:
            for filename in ["manifest.json"] + [t + ".jsonl" for t in FIELDS]:
                archive.add(directory / filename, arcname=filename, recursive=False)
        require(process.wait() == 0, "Encryption failed.")
        out.flush()
        os.fsync(out.fileno())


def unpack(archive, identity, directory):
    require(archive.stat().st_size < LIMIT + 2*MAX_LINE)
    # Decrypt locally before parsing. No archive-supplied filenames are ever extracted.
    with subprocess.Popen([age(), "-d", "-i", str(identity), str(archive.resolve())],
                          stdout=subprocess.PIPE) as proc:
        total = 0
        with proc.stdout as stream, (directory / "input.tar").open("xb") as plain:
            while block := stream.read(MAX_LINE):
                total += len(block)
                require(total <= LIMIT + MAX_LINE)
                plain.write(block)
        require(proc.wait() == 0, "The age identity or ciphertext was rejected.")
    with tarfile.open(directory / "input.tar", "r:") as tar:
        expected = ["manifest.json"] + [name + ".jsonl" for name in FIELDS]
        for i, filename in enumerate(expected):
            item = tar.next()
            require(item and item.type == tarfile.REGTYPE and item.name == filename and
                    not item.pax_headers and not item.sparse and 0 <= item.size <= LIMIT)
            with tar.extractfile(item) as src:
                if i == 0:
                    require(item.size <= 65536)
                    manifest = parse(src.read())
                    require(manifest["formatVersion"] == 1 and manifest["schemaVersion"] in (8, 9, 10) and
                            manifest["scope"] == "installation" and manifest["applicationVersion"] == "0.1.0")
                    require(set(manifest["files"]) == set(expected[1:]))
                    require(str(UUID(manifest["exportId"])) == manifest["exportId"])
                    require(re.fullmatch("[a-f0-9]{32}", manifest["installationId"]))
                    Source(manifest["source"])
                    continue
                stats = manifest["files"][filename]
                digest = hashlib.sha256()
                count = 0
                require(item.size == stats["bytes"])
                with (directory / filename).open("xb") as file:
                    while raw := src.readline(MAX_LINE+1):
                        require(len(raw) <= MAX_LINE and raw.endswith(b"\n"))
                        validate(filename[:-6], parse(raw))
                        digest.update(raw)
                        file.write(raw)
                        count += 1
                require(count == stats["recordCount"] and digest.hexdigest() == stats["sha256"])
        require(tar.next() is None)
    return manifest


def reconstruct(directory, manifest):
    """Rebuild in a new quarantined SQLite file. Never run SQL from an archive."""
    output = directory / "offline.sqlite"
    with closing(sqlite3.connect(output)) as db:
        migrations = sorted((ROOT / "migrations").glob("*.sql"))[:manifest["schemaVersion"]]
        require(len(migrations) == manifest["schemaVersion"])
        for migration in migrations:
            db.executescript(migration.read_text(encoding="utf-8"))
        db.executescript("""
            UPDATE installation SET maintenance=1;
            CREATE TABLE recovery_manifest(data TEXT NOT NULL);
            CREATE TABLE historical(kind TEXT, old_id TEXT, data TEXT, PRIMARY KEY(kind,old_id));
        """)
        with db:
            db.execute("BEGIN IMMEDIATE")
            db.execute("PRAGMA defer_foreign_keys=ON")
            db.execute("INSERT INTO recovery_manifest VALUES(?)", (json.dumps(manifest),))
            for name, fields in FIELDS.items():
                with (directory / (name + ".jsonl")).open("rb") as rows:
                    for raw in rows:
                        row = parse(raw)
                        if name in HISTORY:
                            old_id = row["id"] if name != "members" else json.dumps([row["project"],row["user"]])
                            db.execute("INSERT INTO historical VALUES(?,?,?)", (name, old_id, raw.decode()))
                            continue
                        if name == "forms":
                            row["status"] = "paused" if row["version"] else "draft"
                        if name == "submissions":
                            # Inserting as a test suppresses capture, assignment and alerts.
                            live = row["test"] == 0
                            row["test"] = 1
                        keys = fields.split(",")
                        marks = ",".join("?" for _ in keys)
                        db.execute(f"INSERT INTO {name}({fields}) VALUES({marks})", [row[k] for k in keys])
                        if name == "submissions" and live:
                            db.execute("UPDATE submissions SET test=0 WHERE id=?", (row["id"],))
            for table in ("events", "deliveries", "vault_changes", "session", "members", "account", "destinations"):
                require(db.execute(f"SELECT count(*) FROM {table}").fetchone()[0] == 0)
            require(db.execute("PRAGMA foreign_key_check").fetchone() is None)
            require(db.execute("PRAGMA integrity_check").fetchone()[0] == "ok")
            for name in FIELDS.keys() - HISTORY:
                count = db.execute(f"SELECT count(*) FROM {name}").fetchone()[0]
                require(count == manifest["files"][name + ".jsonl"]["recordCount"])
    return output


def publish(file, target):
    # Neither operation replaces an existing target. Stage on the destination volume.
    if os.name == "nt":
        os.rename(file, target)
    else:
        os.link(file, target)


def verify(archive, identity, parent, target=None):
    with TemporaryDirectory(dir=parent) as tmp:
        staging = Path(tmp)
        manifest = unpack(archive, identity, staging)
        db = reconstruct(staging, manifest)
        if target:
            publish(db, target)
        return manifest


def create(source, email, password, archive, identity):
    require(not archive.exists(), "Choose a new file.")
    age()
    require(identity.is_file(), "Missing age identity.")
    with TemporaryDirectory(dir=archive.parent) as tmp:
        work = Path(tmp)
        source.snapshot(work, email, password)
        encrypted = work / "form-recovery-v1.tar.age"
        encrypt(work, identity, encrypted)
        manifest = verify(encrypted, identity, work)
        publish(encrypted, archive)
        return manifest


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["create", "verify", "restore-offline"])
    parser.add_argument("archive", type=Path)
    parser.add_argument("--identity", required=True, type=Path)
    parser.add_argument("--origin")
    parser.add_argument("--target", type=Path)
    args = parser.parse_args()
    require(input("Is the working directory private and encrypted? [yes/no] ") == "yes")
    if args.action == "create":
        require(args.origin, "Provide --origin with the exact HTTPS source.")
        source = Source(args.origin)
        require(input(f"Pause this entire installation for up to 30 minutes at {args.origin}? Type PAUSE: ") == "PAUSE")
        manifest = create(source, input("Owner email: ").strip(), getpass.getpass("Password: "),
                          args.archive, args.identity)
    else:
        if args.action == "restore-offline":
            require(args.target and not args.target.exists(), "Use --target with a new SQLite path.")
        else:
            require(not args.target, "Use restore-offline to keep the reconstructed database.")
        parent = args.target.parent if args.target else args.archive.parent
        manifest = verify(args.archive, args.identity, parent, args.target)
    print("Verified export", manifest["exportId"], "from", manifest["freezeStartedAt"])
    if args.target:
        print("Offline copy is quarantined. No active accounts, sends or public intake.")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, KeyError, OSError, TypeError, sqlite3.Error, tarfile.TarError, subprocess.SubprocessError) as e:
        sys.exit(f"Recovery stopped ({type(e).__name__}). Check keys, disk, archive and source availability. "
                 "If interrupted during a freeze, check scheduled recovery after 30 minutes.")
