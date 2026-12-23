BEGIN;
LOCK TABLE "user", "account" IN ACCESS EXCLUSIVE MODE;

-- Older seeds stored bcrypt on User. Never overwrite a different credential.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "user" u
    WHERE u.password IS NOT NULL
      AND u.password !~ '^\$2[aby]\$[0-9]{2}\$[./A-Za-z0-9]{53}$'
      AND u.password !~ '^[0-9a-f]{32}:[0-9a-f]{128}$'
  ) THEN
    RAISE EXCEPTION 'Unsupported legacy password format. Resolve before migrating.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM "user" u JOIN account a
      ON a."providerId" = 'credential' AND (a."accountId" = u.id OR a."userId" = u.id)
    WHERE u.password IS NOT NULL AND
      (a."userId" <> u.id OR a."accountId" <> u.id OR a.password <> u.password)
  ) THEN
    RAISE EXCEPTION 'Conflicting account credentials. Resolve before migrating.';
  END IF;
END $$;

INSERT INTO account (id,"accountId","userId","providerId",password,"createdAt","updatedAt")
SELECT gen_random_uuid()::text,id,id,'credential',password,now(),now()
FROM "user" WHERE password IS NOT NULL
ON CONFLICT ("providerId","accountId") DO UPDATE
  SET password = EXCLUDED.password, "updatedAt" = now()
  WHERE account.password IS NULL;

ALTER TABLE "user" DROP COLUMN password;
DROP INDEX "user_email_idx";
CREATE INDEX "user_createdAt_id_idx" ON "user" ("createdAt",id);
CREATE INDEX "verification_expiresAt_idx" ON verification ("expiresAt");
CREATE INDEX "rate_limit_lastRequest_idx" ON rate_limit ("lastRequest");
COMMIT;
