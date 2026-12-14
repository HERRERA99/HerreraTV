-- Read-only projection for catalog queries. Each provider keeps its own media and vault.
CREATE TEMP VIEW media AS
SELECT m.rowid AS rowid, 0 AS account, m.kind, m.unified AS id, m.title, m.search,
       m.category, m.logo, m.description, m.parent AS series_id, m.season, m.episode,
       m.ordinal, m.metadata, m.added, CASE WHEN m.kind IN ('movie','series') THEN NOT EXISTS(
           SELECT 1 FROM main.media x JOIN main.accounts a ON a.id=x.account
           WHERE x.kind=m.kind AND x.unified=m.unified AND a.active=1
           AND (a.kind='xtream' OR (a.addon IS NOT NULL AND EXISTS(SELECT 1 FROM accounts z WHERE z.active=1 AND instr(z.addon,'meta')>0))) AND x.enriched=0)
       ELSE m.enriched END AS enriched, m.name, m.locale, m.year, m.rating,
       m.height, m.unified AS station, m.genres, m.audio, m.adult, m.guide
FROM main.media m JOIN main.accounts p ON p.id=m.account AND p.active=1
WHERE m.rowid=(
    SELECT v.rowid FROM main.media v JOIN main.accounts a ON a.id=v.account
    WHERE v.kind=m.kind AND v.unified=m.unified AND a.active=1
    ORDER BY v.account,v.ordinal LIMIT 1
);
