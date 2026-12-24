-- Short-lived proof of access to the fixed notification mailbox. Excluded from backups.
CREATE TABLE email_confirmations(
 destination TEXT PRIMARY KEY REFERENCES destinations(id) ON DELETE CASCADE,
 digest TEXT NOT NULL,
 expires INTEGER NOT NULL,
 attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 5)
);
CREATE TRIGGER discard_confirmation AFTER UPDATE OF state ON destinations WHEN NEW.state!='tested' BEGIN
 DELETE FROM email_confirmations WHERE destination=NEW.id;
END;
CREATE INDEX destination_tests ON destinations(state,tested);
