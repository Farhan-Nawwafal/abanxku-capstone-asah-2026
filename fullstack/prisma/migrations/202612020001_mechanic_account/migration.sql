-- Existing accounts remain unlinked; only the owner can link a mechanic.
ALTER TABLE "User" ADD COLUMN "mechanicId" TEXT;
CREATE UNIQUE INDEX "User_mechanicId_key" ON "User"("mechanicId");
ALTER TABLE "User" ADD CONSTRAINT "User_mechanicId_fkey"
  FOREIGN KEY ("mechanicId") REFERENCES "Mechanic"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "LoginAttempt_expiresAt_idx" ON "LoginAttempt"("expiresAt");
