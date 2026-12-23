ALTER TABLE "refresh_token" ADD COLUMN "sessionId" TEXT
    REFERENCES "session"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE INDEX "refresh_token_sessionId_idx" ON "refresh_token"("sessionId");
