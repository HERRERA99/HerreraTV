CREATE TABLE accounts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('xtream', 'url', 'file')),
    updated INTEGER NOT NULL,
    vault BLOB NOT NULL
) STRICT;

CREATE TABLE media (
    account INTEGER NOT NULL REFERENCES accounts ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('live', 'movie', 'series', 'episode')),
    id TEXT NOT NULL,
    title TEXT NOT NULL,
    search TEXT NOT NULL,
    category TEXT NOT NULL,
    logo TEXT,
    description TEXT,
    series_id TEXT,
    season INTEGER,
    episode INTEGER,
    ordinal INTEGER NOT NULL,
    playback BLOB NOT NULL,
    PRIMARY KEY (account, kind, id),
    CHECK ((kind='episode') = (series_id IS NOT NULL))
) STRICT;
CREATE INDEX catalog ON media (account, kind, ordinal);
CREATE INDEX categories ON media (account, kind, category, ordinal);
CREATE INDEX episodes ON media (account, series_id) WHERE series_id IS NOT NULL;

-- A temporarily unavailable title may reappear in a later snapshot.
-- Keep personal state independent of ephemeral catalog rows.
CREATE TABLE activity (
    account INTEGER NOT NULL REFERENCES accounts ON DELETE CASCADE,
    kind TEXT NOT NULL,
    id TEXT NOT NULL,
    favorite INTEGER NOT NULL DEFAULT 0,
    position REAL NOT NULL DEFAULT 0,
    duration REAL NOT NULL DEFAULT 0,
    played INTEGER,
    PRIMARY KEY (account, kind, id)
) STRICT;

PRAGMA user_version = 1;
