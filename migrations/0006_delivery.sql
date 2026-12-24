CREATE TABLE destinations(
 id TEXT PRIMARY KEY,project TEXT NOT NULL REFERENCES projects,
 channel TEXT NOT NULL CHECK(channel IN('email','slack')),
 secret TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN('draft','testing','tested','active','disabled')),
 created INTEGER NOT NULL, tested INTEGER, UNIQUE(project,id)
);
CREATE UNIQUE INDEX one_channel ON destinations(project,channel) WHERE state!='disabled';
CREATE TABLE deliveries(
 id TEXT PRIMARY KEY, project TEXT NOT NULL, destination TEXT NOT NULL, submission TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN('pending','sending','accepted','failed','unknown','cancelled')),
 due INTEGER NOT NULL,attempts INTEGER NOT NULL DEFAULT 0,lease INTEGER, fence TEXT, updated INTEGER NOT NULL,
 UNIQUE(destination,submission),FOREIGN KEY(project,destination) REFERENCES destinations(project,id),
 FOREIGN KEY(project,submission) REFERENCES submissions(project,id) ON DELETE CASCADE
);
CREATE INDEX send_due ON deliveries(state,due);
CREATE INDEX send_timeout ON deliveries(state,lease);
CREATE INDEX send_history ON deliveries(project,updated DESC);
CREATE INDEX send_submission ON deliveries(submission);
CREATE TRIGGER notify_submission AFTER INSERT ON submissions WHEN NEW.test=0 BEGIN
 INSERT INTO deliveries(id,project,destination,submission,due,updated)
 SELECT lower(hex(randomblob(16))),NEW.project,id,NEW.id,NEW.created,NEW.created FROM destinations
 WHERE project=NEW.project AND state='active';
END;
CREATE TRIGGER cancel_delivery AFTER UPDATE OF deleted,status ON submissions WHEN NEW.deleted IS NOT NULL OR NEW.status='spam' BEGIN
 UPDATE deliveries SET state='cancelled',updated=unixepoch()*1000 WHERE submission=NEW.id AND state='pending';
END;
CREATE TRIGGER stop_destination AFTER UPDATE OF state ON destinations WHEN NEW.state='disabled' BEGIN
 UPDATE deliveries SET state='cancelled',updated=unixepoch()*1000 WHERE destination=NEW.id AND state='pending';
END;
