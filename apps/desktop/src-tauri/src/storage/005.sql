-- Account zero owns unified activity only. Provider credentials stay in their own vaults.
ALTER TABLE accounts ADD COLUMN active INTEGER DEFAULT 1;
UPDATE accounts SET active=NULL;
INSERT INTO accounts(id,name,kind,updated,vault,active) VALUES(0,'','file',0,X'',0);

ALTER TABLE media ADD COLUMN unified TEXT;
ALTER TABLE media ADD COLUMN parent TEXT;
CREATE INDEX variants ON media(kind,unified,account,ordinal);
CREATE INDEX siblings ON media(parent) WHERE parent IS NOT NULL;
PRAGMA user_version=5;
