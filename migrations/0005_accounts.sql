CREATE TABLE recovery(user TEXT PRIMARY KEY REFERENCES user(id),digest TEXT UNIQUE NOT NULL,created INTEGER NOT NULL);
CREATE TRIGGER password_replaced AFTER UPDATE OF password ON account WHEN NEW.password IS NOT OLD.password BEGIN
 DELETE FROM recovery WHERE user=NEW.userId;
 DELETE FROM session WHERE userId=NEW.userId;
 UPDATE vault_devices SET revoked=unixepoch()*1000 WHERE issuer=NEW.userId AND revoked IS NULL;
 INSERT INTO audit(actor,action,target,created) VALUES(NEW.userId,'password_replaced',NEW.userId,unixepoch()*1000);
END;
ALTER TABLE installation ADD COLUMN claim_email TEXT;
ALTER TABLE installation ADD COLUMN claim_until INTEGER;
ALTER TABLE invites ADD COLUMN pending_email TEXT;
CREATE INDEX project_invites ON invites(project,expires);
