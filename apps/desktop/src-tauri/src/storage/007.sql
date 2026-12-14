-- Channels announced by the guide of each source, replaced by every import.
CREATE TABLE guide_channels (
    account INTEGER NOT NULL REFERENCES accounts ON DELETE CASCADE,
    id TEXT NOT NULL,
    name TEXT NOT NULL,
    search TEXT NOT NULL,
    PRIMARY KEY (account, id)
) STRICT, WITHOUT ROWID;

-- Matches corrected by the viewer, by unified channel. Guide and catalog imports never write here.
CREATE TABLE guide_links (
    channel TEXT PRIMARY KEY,
    account INTEGER NOT NULL REFERENCES accounts ON DELETE CASCADE,
    guide TEXT NOT NULL
) STRICT, WITHOUT ROWID;
CREATE INDEX linked ON guide_links(account, guide);

-- Programmes stay. The next start imports the guides again to learn their channels.
UPDATE accounts SET guided = 0;
PRAGMA user_version = 7;
