-- NULL means the provider has no date and the title was present on first import.
ALTER TABLE media ADD COLUMN added INTEGER;
CREATE INDEX arrivals ON media(account,kind,added DESC,ordinal) WHERE added IS NOT NULL;
CREATE INDEX watching ON activity(account,played DESC) WHERE played IS NOT NULL;
PRAGMA user_version = 3;
