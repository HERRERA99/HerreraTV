-- Existing accounts, activity and encrypted playback data remain intact.
ALTER TABLE media ADD COLUMN metadata TEXT;
ALTER TABLE media ADD COLUMN enriched INTEGER NOT NULL DEFAULT 0;
PRAGMA user_version = 2;
