ALTER TABLE submissions ADD COLUMN tags TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(tags) AND json_type(tags)='array');
CREATE INDEX submissions_by_status ON submissions(project,test,status,deleted,created DESC,id DESC);
CREATE INDEX submissions_by_assignee ON submissions(project,assignee);
CREATE INDEX invitation_expiry ON invites(expires);
CREATE TRIGGER detach_member AFTER DELETE ON members BEGIN
 UPDATE submissions SET assignee=NULL,rev=rev+1 WHERE project=OLD.project AND assignee=OLD.user;
 DELETE FROM invites WHERE project=OLD.project AND issuer=OLD.user AND used_by IS NULL;
END;
