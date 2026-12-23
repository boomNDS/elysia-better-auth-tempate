BEGIN;
-- Every issued token already has a unique SHA-256 digest.
ALTER TABLE refresh_token DROP COLUMN "tokenHash";
UPDATE refresh_token SET revoked = true, "updatedAt" = now() WHERE "sessionId" IS NULL AND NOT revoked;
CREATE INDEX "refresh_token_userId_revoked_createdAt_id_idx" ON refresh_token ("userId", revoked, "createdAt", id);
DROP INDEX "refresh_token_userId_idx";
COMMIT;
