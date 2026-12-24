"""Offline response mirror. Requires Python 3.12+ and an owner-controlled encrypted directory."""
import argparse
from contextlib import closing
import csv
import getpass
import json
import os
from pathlib import Path
import re
import sqlite3
import sys
import time
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, build_opener, HTTPRedirectHandler
from urllib.error import HTTPError
from uuid import UUID


class RefuseRedirects(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def require(condition, message="Invalid server response. Sync stopped."):
    if not condition:
        raise ValueError(message)


def number(value):
    require(isinstance(value, str) and re.fullmatch(r"0|[1-9][0-9]{0,15}", value))
    n = int(value)
    require(n <= 9007199254740991)
    return n


def client(origin, token):
    parsed = urlsplit(origin)
    require(parsed.scheme == "https" and parsed.hostname and not parsed.username and
            not parsed.password and parsed.port in (None, 443) and origin == "https://" + parsed.netloc,
            "Enter the exact HTTPS origin without a path.")
    require(re.fullmatch("[a-zA-Z0-9_-]{44}", token), "Invalid token format.")
    opener = build_opener(RefuseRedirects())

    def call(route, **params):
        url = origin + "/api/v1/vault/" + route
        body = None
        if route == "ack":
            body = json.dumps(params).encode()
        elif params:
            url += "?" + urlencode(params)
        req = Request(url, data=body, headers={
            "User-Agent": "Formnyx-Vault/0.1 (+https://github.com/formnyx/formnyx)",
            "Authorization": "Bearer " + token,
            "Accept": "application/json",
            "Content-Type": "application/json",
        })
        with opener.open(req, timeout=15) as response:
            data = response.read(2097153)
            require(len(data) <= 2097152)
            return json.loads(data)
    return call


def initialize(db, state):
    require(state.get("protocol") == 1 and state["scope"] == "responses")
    db.executescript("""
        CREATE TABLE records(id TEXT PRIMARY KEY, item TEXT NOT NULL);
        CREATE TABLE progress(installation TEXT, org TEXT, epoch TEXT, phase TEXT,
            last_id TEXT, seq INTEGER, through_seq INTEGER, last_report TEXT);
    """)
    with db:
        db.execute("INSERT INTO progress VALUES(?,?,?,'baseline','',?,NULL,NULL)",
                   (state["installationId"], state["orgId"], state["epoch"], number(state["head"])))


def save(db, org, item):
    require(item["orgId"] == org and isinstance(item["fields"], dict) and
            str(UUID(item["id"])) == item["id"])
    db.execute("INSERT INTO records VALUES(?,?) ON CONFLICT(id) DO UPDATE SET item=excluded.item",
               (item["id"], json.dumps(item, ensure_ascii=False, separators=(",", ":"))))


def sync(db, call):
    state = call("state")
    installation, org, epoch, phase, last, seq, through, _ = db.execute("SELECT * FROM progress").fetchone()
    require(state.get("protocol") == 1 and state["scope"] == "responses" and
            (installation, org, epoch) == (state["installationId"], state["orgId"], state["epoch"]) and
            number(state["floor"]) <= seq <= number(state["head"]),
            "Scope, epoch or cursor changed. Preserve this copy and enroll a new directory.")
    started = time.monotonic()
    for _ in range(20):
        if time.monotonic() - started > 120:
            break
        if phase == "baseline":
            page = call("baseline", epoch=epoch, startHead=str(seq), afterId=last, limit=10)
            require(page["epoch"] == epoch and number(page["startHead"]) == seq and
                    isinstance(page["done"], bool) and len(page["items"]) <= 10)
            with db:
                for row in page["items"]:
                    require(row["id"] > last)
                    save(db, org, row)
                    last = row["id"]
                require(page["nextAfterId"] == last and (page["done"] or page["items"]))
                phase = "catchup" if page["done"] else "baseline"
                db.execute("UPDATE progress SET phase=?,last_id=?", (phase, last))
            if phase == "baseline":
                continue
            state = call("state")
            require(state["epoch"] == epoch and state["orgId"] == org and
                    state["installationId"] == installation and number(state["floor"]) <= seq)
        if through is None:
            through = number(state["head"])
        require(seq <= through <= number(state["head"]))
        if seq < through:
            page = call("changes", epoch=epoch, after=str(seq), through=str(through), limit=10)
            require(page["epoch"] == epoch and number(page["from"]) == seq and
                    number(page["through"]) == through and 0 < len(page["items"]) <= 10)
            with db:
                for item in page["items"]:
                    seq += 1
                    require(number(item["seq"]) == seq and seq <= through)
                    if item["op"] == "purge":
                        db.execute("DELETE FROM records WHERE id=?", (item["id"],))
                    else:
                        require(item["op"] == "upsert")
                        save(db, org, item["response"])
                require(seq == number(page["next"]) and page["done"] is (seq == through))
                db.execute("UPDATE progress SET seq=?, through_seq=?", (seq, through))
        if seq == through:
            if phase == "catchup":
                require(db.execute("PRAGMA integrity_check").fetchone()[0] == "ok")
            with db:
                db.execute("UPDATE progress SET phase='complete', through_seq=NULL")
            reply = call("ack", epoch=epoch, seq=str(seq), baselineComplete=True)
            require(number(reply["seq"]) == seq)
            with db:
                db.execute("UPDATE progress SET last_report=?", (reply["reportedAt"],))
            print("Committed through change", seq, "· reported head", reply["head"])
            return
    print("Partial cycle. Run sync again to continue.")


def safe(text):
    return "'" + text if re.match(r"^(?:[\\t\\r\\n]|\\s*[=+@-])", text) else text


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("command", choices=("init", "sync", "status", "list", "export", "check"))
    parser.add_argument("--format", choices=("jsonl", "csv"), default="jsonl")
    args = parser.parse_args()
    base = args.directory.resolve()
    os.umask(0o077)
    if args.command == "init":
        require(not base.exists(), "Choose a new directory on an encrypted volume.")
        require(input("Is this private local storage on an encrypted volume? [yes/no] ") == "yes",
                "Set up an encrypted folder first.")
        origin = input("HTTPS origin: ").strip().rstrip("/")
        token = getpass.getpass("Device token: ")
        state = client(origin, token)("state")
        print("Installation", state["installationId"], "organization", state["orgId"])
        require(input("Copy this organization? [yes/no] ") == "yes", "Cancelled.")
        base.mkdir(mode=0o700)
        (base / "origin").write_text(origin, encoding="utf-8")
        with closing(sqlite3.connect(base / "mirror.sqlite")) as db:
            initialize(db, state)
        print("Initialized. Run sync to copy records. No token was stored.")
        return
    require((base / "mirror.sqlite").is_file(), "Initialize a vault first.")
    with closing(sqlite3.connect(base / "mirror.sqlite", timeout=1)) as db:
        db.execute("PRAGMA synchronous=FULL")
        db.execute("PRAGMA temp_store=MEMORY")
        if args.command == "sync":
            # A separate SQLite file holds the cross-process lock over network calls and page commits.
            with closing(sqlite3.connect(base / "sync.lock", timeout=0)) as lock:
                lock.execute("BEGIN IMMEDIATE")
                sync(db, client((base / "origin").read_text(encoding="utf-8"),
                                getpass.getpass("Device token: ")))
            return
        if args.command == "check":
            print(db.execute("PRAGMA integrity_check").fetchone()[0])
            return
        _, org, _, phase, _, seq, through, report = db.execute("SELECT * FROM progress").fetchone()
        if args.command == "status":
            print(org, phase, "cursor", seq, "target", through, "last report", report)
            return
        require(phase == "complete", "Initial copy is incomplete. Continue syncing.")
        if args.command == "list":
            for item, in db.execute("SELECT item FROM records ORDER BY rowid DESC LIMIT 25"):
                print(json.dumps(json.loads(item), ensure_ascii=True))
            return
        print("Sensitive plaintext output. Protect the destination.", file=sys.stderr)
        sys.stdout.reconfigure(encoding="utf-8", newline="")
        writer = csv.writer(sys.stdout)
        if args.format == "csv":
            writer.writerow(["id", "received", "fields_json", "deleted"])
        for item, in db.execute("SELECT item FROM records ORDER BY id"):
            if args.format == "jsonl":
                print(item)
            else:
                row = json.loads(item)
                writer.writerow([safe(x) for x in (row["id"], row["receivedAt"],
                                 json.dumps(row["fields"]), row["deletedAt"] or "")])


if __name__ == "__main__":
    try:
        main()
    except HTTPError as error:
        sys.exit(f"HTTP {error.code}. Check device authorization and cursor. Existing data retained.")
    except (ValueError, KeyError, TypeError, OSError, sqlite3.Error) as error:
        sys.exit(f"Vault stopped ({type(error).__name__}). Check scope, network and disk before retrying.")
