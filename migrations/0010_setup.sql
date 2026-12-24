-- A short-lived owner code, visible only to the deployment's D1 operators.
-- This table never holds the master key or the setup signing key.
CREATE TABLE formnyx_setup (
  code TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  id INTEGER PRIMARY KEY CHECK (id=1)
);
CREATE TRIGGER retire_owner_code AFTER UPDATE OF owner ON installation
WHEN NEW.owner IS NOT NULL BEGIN
  DELETE FROM formnyx_setup;
END;

-- Serialize initial key generation across overlapping builds.
ALTER TABLE installation ADD COLUMN provision_until INTEGER;
