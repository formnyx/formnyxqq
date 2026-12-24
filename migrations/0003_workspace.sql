CREATE TABLE orgs(id TEXT PRIMARY KEY,name TEXT NOT NULL);
CREATE TABLE projects(id TEXT PRIMARY KEY,org TEXT NOT NULL REFERENCES orgs,name TEXT NOT NULL, UNIQUE(org,id));
CREATE TABLE members(
 project TEXT REFERENCES projects,user TEXT REFERENCES user,role TEXT NOT NULL CHECK(role IN('owner','manager','operator','viewer')),
 PRIMARY KEY(project,user));
CREATE INDEX by_user ON members(user,project);
CREATE TABLE invites(digest TEXT PRIMARY KEY,project TEXT REFERENCES projects,role TEXT NOT NULL,issuer TEXT NOT NULL,expires INTEGER NOT NULL,used_by TEXT);
CREATE TABLE forms(
 id TEXT PRIMARY KEY,project TEXT NOT NULL REFERENCES projects,public TEXT UNIQUE NOT NULL,
 name TEXT NOT NULL,draft TEXT NOT NULL,rev INTEGER NOT NULL DEFAULT 1,status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','active','paused','archived')),
 version TEXT,created INTEGER NOT NULL,UNIQUE(project,id),FOREIGN KEY(id,version) REFERENCES versions(form,id));
CREATE INDEX project_forms ON forms(project,created);
CREATE TABLE versions(id TEXT PRIMARY KEY,form TEXT NOT NULL REFERENCES forms,config TEXT NOT NULL,created INTEGER NOT NULL,UNIQUE(form,id));
CREATE TABLE submissions(
 id TEXT PRIMARY KEY,project TEXT NOT NULL,form TEXT NOT NULL,version TEXT NOT NULL,test INTEGER NOT NULL CHECK(test IN(0,1)),
 payload TEXT NOT NULL,created INTEGER NOT NULL,status TEXT DEFAULT 'new' NOT NULL CHECK(status IN('new','in_progress','resolved','archived','spam')),
 unread INTEGER NOT NULL DEFAULT 1,assignee TEXT,rev INTEGER NOT NULL DEFAULT 1,deleted INTEGER,purge_after INTEGER,
 UNIQUE(project,id),FOREIGN KEY(project,form) REFERENCES forms(project,id),FOREIGN KEY(form,version) REFERENCES versions(form,id));
CREATE INDEX inbox ON submissions(project,test,deleted,created DESC,id DESC);
CREATE INDEX by_form ON submissions(form,test,created DESC,id DESC);
CREATE INDEX purge ON submissions(purge_after);
CREATE TABLE dedupe(form TEXT NOT NULL,digest TEXT NOT NULL,hash TEXT NOT NULL,submission TEXT NOT NULL,version TEXT NOT NULL,
 expires INTEGER NOT NULL,removed INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(form,digest),FOREIGN KEY(form,version) REFERENCES versions(form,id));
CREATE INDEX expiry ON dedupe(expires);
CREATE INDEX dedupe_id ON dedupe(submission);
CREATE TABLE notes(id TEXT PRIMARY KEY,submission TEXT REFERENCES submissions ON DELETE CASCADE,user TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL);
CREATE INDEX by_submission ON notes(submission,created);
CREATE TABLE events(id TEXT PRIMARY KEY,submission TEXT UNIQUE NOT NULL REFERENCES submissions ON DELETE CASCADE,state TEXT NOT NULL DEFAULT 'pending',due INTEGER NOT NULL,fence TEXT);
CREATE INDEX due_events ON events(state,due);
CREATE TRIGGER remove_effects AFTER UPDATE OF deleted ON submissions BEGIN
 UPDATE dedupe SET removed=NEW.deleted IS NOT NULL WHERE submission=NEW.id;
 UPDATE events SET state='cancelled' WHERE NEW.deleted IS NOT NULL AND submission=NEW.id AND state IN ('pending','leased');
END;
CREATE TRIGGER on_create AFTER INSERT ON submissions WHEN NEW.test=0 AND json_extract((SELECT config FROM versions WHERE id=NEW.version),'$.autoAssign') IS NOT NULL BEGIN
 INSERT INTO events(id,submission,due) VALUES(NEW.id,NEW.id,NEW.created);
END;
CREATE TABLE audit(id INTEGER PRIMARY KEY,project TEXT REFERENCES projects,actor TEXT NOT NULL,action TEXT NOT NULL,target TEXT NOT NULL,created INTEGER NOT NULL);
CREATE INDEX history ON audit(project,created);
