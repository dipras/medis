ALTER TABLE "LoginAttempt" ADD COLUMN "windowStartedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "AuditEvent" ADD COLUMN "details" JSONB;
CREATE TABLE "WorkNotification" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "recordId" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "eventKey" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "readAt" TIMESTAMP(3),
  CONSTRAINT "WorkNotification_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "WorkNotification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "WorkNotification_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "ExaminationRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "WorkNotification_eventKey_userId_key" ON "WorkNotification"("eventKey", "userId");
CREATE INDEX "WorkNotification_userId_readAt_createdAt_idx" ON "WorkNotification"("userId", "readAt", "createdAt");
CREATE INDEX "WorkNotification_recordId_idx" ON "WorkNotification"("recordId");
