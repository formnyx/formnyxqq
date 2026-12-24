CREATE TABLE vault_state(
 org TEXT PRIMARY KEY REFERENCES orgs(id),
 epoch TEXT NOT NULL,
 head INTEGER NOT NULL DEFAULT 0 CHECK(head BETWEEN 0 AND 9007199254740991),
 floor INTEGER NOT NULL DEFAULT 0 CHECK(floor BETWEEN 0 AND head),
 enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN(0,1))
);
INSERT INTO vault_state(org,epoch) SELECT id,lower(hex(randomblob(16))) FROM orgs;
CREATE TRIGGER create_vault AFTER INSERT ON orgs BEGIN
 INSERT INTO vault_state(org,epoch) VALUES(NEW.id,lower(hex(randomblob(16))));
END;
CREATE TABLE vault_changes(
 org TEXT NOT NULL REFERENCES orgs,epoch TEXT NOT NULL,seq INTEGER NOT NULL,
 submission TEXT NOT NULL,op TEXT NOT NULL CHECK(op IN('upsert','purge')),
 created INTEGER NOT NULL,PRIMARY KEY(org,epoch,seq)
);
CREATE INDEX vault_expiry ON vault_changes(created,org,epoch,seq);
CREATE TABLE vault_devices(
 id TEXT PRIMARY KEY, org TEXT NOT NULL REFERENCES orgs, issuer TEXT NOT NULL REFERENCES user, digest TEXT UNIQUE NOT NULL,
 label TEXT NOT NULL,created INTEGER NOT NULL,expires INTEGER NOT NULL,revoked INTEGER,
 ack INTEGER,reported INTEGER
);
CREATE INDEX devices_org ON vault_devices(org,created DESC);
CREATE INDEX vault_baseline ON submissions(project,test,id);
CREATE TRIGGER capture_0 AFTER INSERT ON submissions WHEN NEW.test=0  BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM projects p JOIN vault_state v ON p.org=v.org WHERE p.id=NEW.project) THEN RAISE(ABORT,'Missing vault state') END;
 UPDATE vault_state SET head=head+1 WHERE org=(SELECT org FROM projects WHERE id=NEW.project) AND enabled=1;
 INSERT INTO vault_changes SELECT org,epoch,head,NEW.id,'upsert',unixepoch()*1000 FROM vault_state WHERE org=(SELECT org FROM projects WHERE id=NEW.project) AND enabled=1;
END;

CREATE TRIGGER capture_1 AFTER UPDATE OF deleted ON submissions WHEN NEW.test=0 AND NEW.deleted IS NOT OLD.deleted BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM projects p JOIN vault_state v ON p.org=v.org WHERE p.id=NEW.project) THEN RAISE(ABORT,'Missing vault state') END;
 UPDATE vault_state SET head=head+1 WHERE org=(SELECT org FROM projects WHERE id=NEW.project) AND enabled=1;
 INSERT INTO vault_changes SELECT org,epoch,head,NEW.id,'upsert',unixepoch()*1000 FROM vault_state WHERE org=(SELECT org FROM projects WHERE id=NEW.project) AND enabled=1;
END;

CREATE TRIGGER capture_2 AFTER DELETE ON submissions WHEN OLD.test=0  BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM projects p JOIN vault_state v ON p.org=v.org WHERE p.id=OLD.project) THEN RAISE(ABORT,'Missing vault state') END;
 UPDATE vault_state SET head=head+1 WHERE org=(SELECT org FROM projects WHERE id=OLD.project) AND enabled=1;
 INSERT INTO vault_changes SELECT org,epoch,head,OLD.id,'purge',unixepoch()*1000 FROM vault_state WHERE org=(SELECT org FROM projects WHERE id=OLD.project) AND enabled=1;
END;
