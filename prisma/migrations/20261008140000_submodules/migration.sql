CREATE INDEX "Attachment_resultId_idx" ON "Attachment"("resultId");
CREATE INDEX "ClinicalNote_resultId_idx" ON "ClinicalNote"("resultId");
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_resultId_fkey"
  FOREIGN KEY ("resultId") REFERENCES "TestResult"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ClinicalNote" ADD CONSTRAINT "ClinicalNote_resultId_fkey"
  FOREIGN KEY ("resultId") REFERENCES "TestResult"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
