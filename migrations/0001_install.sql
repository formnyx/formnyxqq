PRAGMA foreign_keys=ON;
CREATE TABLE installation (
 id INTEGER PRIMARY KEY CHECK(id=1),
 instance TEXT NOT NULL UNIQUE DEFAULT (lower(hex(randomblob(16)))),
 owner TEXT, origin TEXT, key_check TEXT,
 maintenance INTEGER NOT NULL DEFAULT 0,
 last_cron INTEGER, probe_sent INTEGER, probe_received INTEGER
);
INSERT INTO installation(id) VALUES(1);
