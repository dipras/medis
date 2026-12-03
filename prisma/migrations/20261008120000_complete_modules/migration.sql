-- AlterTable
ALTER TABLE "ClinicalNote" ADD COLUMN     "resultId" TEXT;

-- AlterTable
ALTER TABLE "PanelDefinition" ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "TestResult" ADD COLUMN     "reviewState" TEXT NOT NULL DEFAULT 'unreviewed',
ADD COLUMN     "reviewedRevision" INTEGER,
ADD COLUMN     "revision" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "verifiedAt" TIMESTAMP(3),
ADD COLUMN     "verifiedById" TEXT,
ADD COLUMN     "verifiedByName" TEXT;

-- CreateTable
CREATE TABLE "PanelVersion" (
    "id" TEXT NOT NULL,
    "panelId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "snapshot" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PanelVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResultReview" (
    "id" TEXT NOT NULL,
    "resultId" TEXT NOT NULL,
    "resultRevision" INTEGER NOT NULL,
    "outcome" TEXT NOT NULL,
    "comment" TEXT,
    "authorId" TEXT NOT NULL,
    "authorName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ResultReview_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PanelVersion_panelId_version_key" ON "PanelVersion"("panelId", "version");

-- CreateIndex
CREATE INDEX "ResultReview_resultId_createdAt_idx" ON "ResultReview"("resultId", "createdAt");

-- AddForeignKey
ALTER TABLE "PanelVersion" ADD CONSTRAINT "PanelVersion_panelId_fkey" FOREIGN KEY ("panelId") REFERENCES "PanelDefinition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResultReview" ADD CONSTRAINT "ResultReview_resultId_fkey" FOREIGN KEY ("resultId") REFERENCES "TestResult"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE TRIGGER result_review_immutable BEFORE UPDATE OR DELETE ON "ResultReview" FOR EACH ROW EXECUTE FUNCTION reject_immutable_change();
CREATE TRIGGER panel_version_immutable BEFORE UPDATE OR DELETE ON "PanelVersion" FOR EACH ROW EXECUTE FUNCTION reject_immutable_change();
