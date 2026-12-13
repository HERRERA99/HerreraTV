-- Values read from provider labels and metadata, filled for existing rows by the migration.
ALTER TABLE media ADD COLUMN name TEXT NOT NULL DEFAULT '';
ALTER TABLE media ADD COLUMN locale TEXT;
ALTER TABLE media ADD COLUMN year INTEGER;
ALTER TABLE media ADD COLUMN rating REAL;
ALTER TABLE media ADD COLUMN height INTEGER;
-- Equal for the sources of a channel and for the editions of a title.
ALTER TABLE media ADD COLUMN station TEXT NOT NULL DEFAULT '';
-- Keys between bars: |drama|crimen|
ALTER TABLE media ADD COLUMN genres TEXT;
ALTER TABLE media ADD COLUMN audio TEXT;
ALTER TABLE media ADD COLUMN adult INTEGER NOT NULL DEFAULT 0;
ALTER TABLE media ADD COLUMN guide TEXT;
CREATE INDEX stations ON media(account, kind, station, ordinal);

-- Dismissed from Continue watching until it is played again.
ALTER TABLE activity ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0;

-- A playlist guide address can hold credentials, so it is sealed like a playback URL.
ALTER TABLE accounts ADD COLUMN guide BLOB;
ALTER TABLE accounts ADD COLUMN guided INTEGER NOT NULL DEFAULT 0;

CREATE TABLE programmes (
    account INTEGER NOT NULL REFERENCES accounts ON DELETE CASCADE,
    channel TEXT NOT NULL,
    start INTEGER NOT NULL,
    stop INTEGER NOT NULL,
    title TEXT NOT NULL,
    description TEXT,
    PRIMARY KEY (account, channel, start)
) STRICT, WITHOUT ROWID;

-- Guide identifiers come with the next catalog import. Make the current one stale.
UPDATE accounts SET updated = updated - 86400;
PRAGMA user_version = 4;
