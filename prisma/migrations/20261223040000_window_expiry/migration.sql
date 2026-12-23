BEGIN;
-- Old keys include the bucket number and cannot be reused by the new counters.
ALTER TABLE rate_limit ADD COLUMN "expiresAt" TIMESTAMPTZ(3) NOT NULL DEFAULT now();
ALTER TABLE rate_limit ALTER COLUMN "expiresAt" DROP DEFAULT;
ALTER TABLE rate_limit DROP COLUMN "lastRequest";
CREATE INDEX "rate_limit_expiresAt_idx" ON rate_limit ("expiresAt");
COMMIT;
