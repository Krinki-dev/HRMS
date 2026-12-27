-- Operational tenant PostgreSQL only.
-- Refresh-token rotation revokes the presented token before issuing a successor.
BEGIN;

-- Duplicate blacklist entries are semantically equivalent revocations; keep one.
DELETE FROM token_blacklist older
USING token_blacklist newer
WHERE older.token_hash = newer.token_hash
  AND older.ctid < newer.ctid;

CREATE UNIQUE INDEX IF NOT EXISTS token_blacklist_token_hash_key
  ON token_blacklist (token_hash);

COMMIT;
