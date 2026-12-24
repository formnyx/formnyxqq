CREATE TABLE kit_freeze(id TEXT PRIMARY KEY,digest TEXT NOT NULL UNIQUE,started INTEGER NOT NULL,expires INTEGER NOT NULL,owner TEXT NOT NULL);
CREATE TRIGGER invite_created AFTER INSERT ON invites BEGIN
 INSERT INTO audit(project,actor,action,target,created) VALUES(NEW.project,NEW.issuer,'invitation_created',substr(NEW.digest,1,24),unixepoch()*1000);
END;
CREATE TRIGGER invite_accepted AFTER UPDATE OF used_by ON invites WHEN NEW.used_by IS NOT NULL BEGIN
 INSERT INTO audit(project,actor,action,target,created) VALUES(NEW.project,NEW.used_by,'invitation_accepted',NEW.role,unixepoch()*1000);
END;
CREATE TRIGGER member_removed AFTER DELETE ON members BEGIN
 INSERT INTO audit(project,actor,action,target,created) SELECT OLD.project,owner,'member_removed',OLD.user,unixepoch()*1000 FROM installation;
END;
CREATE TRIGGER device_audit AFTER INSERT ON vault_devices BEGIN
 INSERT INTO audit(actor,action,target,created) VALUES(NEW.issuer,'device_added',NEW.id,NEW.created);
END;
CREATE TRIGGER revoked_audit AFTER UPDATE OF revoked ON vault_devices WHEN OLD.revoked IS NULL AND NEW.revoked IS NOT NULL BEGIN
 INSERT INTO audit(actor,action,target,created) VALUES(NEW.issuer,'device_revoked',NEW.id,NEW.revoked);
END;
-- Late writers that began before a freeze cannot alter a page of the snapshot.
CREATE TRIGGER freeze_orgs_insert BEFORE INSERT ON orgs WHEN EXISTS(SELECT 1 FROM kit_freeze) BEGIN
 SELECT RAISE(ABORT,'Installation snapshot in progress');
END;
CREATE TRIGGER freeze_orgs_update BEFORE UPDATE ON orgs WHEN EXISTS(SELECT 1 FROM kit_freeze) BEGIN
 SELECT RAISE(ABORT,'Installation snapshot in progress');
END;
CREATE TRIGGER freeze_orgs_delete BEFORE DELETE ON orgs WHEN EXISTS(SELECT 1 FROM kit_freeze) BEGIN
 SELECT RAISE(ABORT,'Installation snapshot in progress');
END;
CREATE TRIGGER freeze_projects_insert BEFORE INSERT ON projects WHEN EXISTS(SELECT 1 FROM kit_freeze) BEGIN
 SELECT RAISE(ABORT,'Installation snapshot in progress');
END;
CREATE TRIGGER freeze_projects_update BEFORE UPDATE ON projects WHEN EXISTS(SELECT 1 FROM kit_freeze) BEGIN
 SELECT RAISE(ABORT,'Installation snapshot in progress');
END;
CREATE TRIGGER freeze_projects_delete BEFORE DELETE ON projects WHEN EXISTS(SELECT 1 FROM kit_freeze) BEGIN
 SELECT RAISE(ABORT,'Installation snapshot in progress');
END;
CREATE TRIGGER freeze_forms_insert BEFORE INSERT ON forms WHEN EXISTS(SELECT 1 FROM kit_freeze) BEGIN
 SELECT RAISE(ABORT,'Installation snapshot in progress');
END;
CREATE TRIGGER freeze_forms_update BEFORE UPDATE ON forms WHEN EXISTS(SELECT 1 FROM kit_freeze) BEGIN
 SELECT RAISE(ABORT,'Installation snapshot in progress');
END;
CREATE TRIGGER freeze_forms_delete BEFORE DELETE ON forms WHEN EXISTS(SELECT 1 FROM kit_freeze) BEGIN
 SELECT RAISE(ABORT,'Installation snapshot in progress');
END;
CREATE TRIGGER freeze_versions_insert BEFORE INSERT ON versions WHEN EXISTS(SELECT 1 FROM kit_freeze) BEGIN
 SELECT RAISE(ABORT,'Installation snapshot in progress');
END;
CREATE TRIGGER freeze_versions_update BEFORE UPDATE ON versions WHEN EXISTS(SELECT 1 FROM kit_freeze) BEGIN
 SELECT RAISE(ABORT,'Installation snapshot in progress');
END;
CREATE TRIGGER freeze_versions_delete BEFORE DELETE ON versions WHEN EXISTS(SELECT 1 FROM kit_freeze) BEGIN
 SELECT RAISE(ABORT,'Installation snapshot in progress');
END;
CREATE TRIGGER freeze_submissions_insert BEFORE INSERT ON submissions WHEN EXISTS(SELECT 1 FROM kit_freeze) BEGIN
 SELECT RAISE(ABORT,'Installation snapshot in progress');
END;
CREATE TRIGGER freeze_submissions_update BEFORE UPDATE ON submissions WHEN EXISTS(SELECT 1 FROM kit_freeze) BEGIN
 SELECT RAISE(ABORT,'Installation snapshot in progress');
END;
CREATE TRIGGER freeze_submissions_delete BEFORE DELETE ON submissions WHEN EXISTS(SELECT 1 FROM kit_freeze) BEGIN
 SELECT RAISE(ABORT,'Installation snapshot in progress');
END;
CREATE TRIGGER freeze_notes_insert BEFORE INSERT ON notes WHEN EXISTS(SELECT 1 FROM kit_freeze) BEGIN
 SELECT RAISE(ABORT,'Installation snapshot in progress');
END;
CREATE TRIGGER freeze_notes_update BEFORE UPDATE ON notes WHEN EXISTS(SELECT 1 FROM kit_freeze) BEGIN
 SELECT RAISE(ABORT,'Installation snapshot in progress');
END;
CREATE TRIGGER freeze_notes_delete BEFORE DELETE ON notes WHEN EXISTS(SELECT 1 FROM kit_freeze) BEGIN
 SELECT RAISE(ABORT,'Installation snapshot in progress');
END;
CREATE TRIGGER freeze_user_insert BEFORE INSERT ON user WHEN EXISTS(SELECT 1 FROM kit_freeze) BEGIN
 SELECT RAISE(ABORT,'Installation snapshot in progress');
END;
CREATE TRIGGER freeze_user_update BEFORE UPDATE ON user WHEN EXISTS(SELECT 1 FROM kit_freeze) BEGIN
 SELECT RAISE(ABORT,'Installation snapshot in progress');
END;
CREATE TRIGGER freeze_user_delete BEFORE DELETE ON user WHEN EXISTS(SELECT 1 FROM kit_freeze) BEGIN
 SELECT RAISE(ABORT,'Installation snapshot in progress');
END;
CREATE TRIGGER freeze_members_insert BEFORE INSERT ON members WHEN EXISTS(SELECT 1 FROM kit_freeze) BEGIN
 SELECT RAISE(ABORT,'Installation snapshot in progress');
END;
CREATE TRIGGER freeze_members_update BEFORE UPDATE ON members WHEN EXISTS(SELECT 1 FROM kit_freeze) BEGIN
 SELECT RAISE(ABORT,'Installation snapshot in progress');
END;
CREATE TRIGGER freeze_members_delete BEFORE DELETE ON members WHEN EXISTS(SELECT 1 FROM kit_freeze) BEGIN
 SELECT RAISE(ABORT,'Installation snapshot in progress');
END;
CREATE TRIGGER freeze_destinations_insert BEFORE INSERT ON destinations WHEN EXISTS(SELECT 1 FROM kit_freeze) BEGIN
 SELECT RAISE(ABORT,'Installation snapshot in progress');
END;
CREATE TRIGGER freeze_destinations_update BEFORE UPDATE ON destinations WHEN EXISTS(SELECT 1 FROM kit_freeze) BEGIN
 SELECT RAISE(ABORT,'Installation snapshot in progress');
END;
CREATE TRIGGER freeze_destinations_delete BEFORE DELETE ON destinations WHEN EXISTS(SELECT 1 FROM kit_freeze) BEGIN
 SELECT RAISE(ABORT,'Installation snapshot in progress');
END;
CREATE TRIGGER freeze_deliveries_insert BEFORE INSERT ON deliveries WHEN EXISTS(SELECT 1 FROM kit_freeze) BEGIN
 SELECT RAISE(ABORT,'Installation snapshot in progress');
END;
CREATE TRIGGER freeze_deliveries_update BEFORE UPDATE ON deliveries WHEN EXISTS(SELECT 1 FROM kit_freeze) BEGIN
 SELECT RAISE(ABORT,'Installation snapshot in progress');
END;
CREATE TRIGGER freeze_deliveries_delete BEFORE DELETE ON deliveries WHEN EXISTS(SELECT 1 FROM kit_freeze) BEGIN
 SELECT RAISE(ABORT,'Installation snapshot in progress');
END;
CREATE TRIGGER freeze_audit_insert BEFORE INSERT ON audit WHEN EXISTS(SELECT 1 FROM kit_freeze) BEGIN
 SELECT RAISE(ABORT,'Installation snapshot in progress');
END;
CREATE TRIGGER freeze_audit_update BEFORE UPDATE ON audit WHEN EXISTS(SELECT 1 FROM kit_freeze) BEGIN
 SELECT RAISE(ABORT,'Installation snapshot in progress');
END;
CREATE TRIGGER freeze_audit_delete BEFORE DELETE ON audit WHEN EXISTS(SELECT 1 FROM kit_freeze) BEGIN
 SELECT RAISE(ABORT,'Installation snapshot in progress');
END;
