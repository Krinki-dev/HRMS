-- Operational tenant PostgreSQL only.
-- Refresh-token rotation revokes the presented token before issuing a successor.
BEGIN;

-- Duplicate blacklist entries are semantically equivalent revocations; keep one.
DELETE FROM public.token_blacklist older
USING public.token_blacklist newer
WHERE older.token_hash = newer.token_hash
  AND older.ctid < newer.ctid;

CREATE UNIQUE INDEX IF NOT EXISTS idx_token_blacklist_token_hash_unique
  ON public.token_blacklist (token_hash);

COMMIT;
