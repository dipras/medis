CREATE TABLE "AiGuideline" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "organizationId" TEXT NOT NULL REFERENCES "Organization"("id") ON DELETE RESTRICT,
  "code" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1 CHECK ("version" > 0),
  "reference" TEXT NOT NULL,
  "content" TEXT NOT NULL,
  "categoryIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "status" TEXT NOT NULL DEFAULT 'draft' CHECK ("status" IN ('draft','approved','retired')),
  "revision" INTEGER NOT NULL DEFAULT 0,
  "createdBy" TEXT NOT NULL,
  "approvedBy" TEXT,
  "approvedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "AiGuideline_organizationId_code_version_key" ON "AiGuideline"("organizationId","code","version");
CREATE INDEX "AiGuideline_organizationId_status_idx" ON "AiGuideline"("organizationId","status");
CREATE FUNCTION protect_approved_ai_guideline() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."approvedAt" IS NOT NULL AND (
    TG_OP = 'DELETE' OR NEW."content" IS DISTINCT FROM OLD."content"
    OR NEW."code" IS DISTINCT FROM OLD."code" OR NEW."version" IS DISTINCT FROM OLD."version"
    OR NEW."title" IS DISTINCT FROM OLD."title" OR NEW."reference" IS DISTINCT FROM OLD."reference"
    OR NEW."categoryIds" IS DISTINCT FROM OLD."categoryIds"
    OR NEW."organizationId" IS DISTINCT FROM OLD."organizationId"
    OR NEW."approvedBy" IS DISTINCT FROM OLD."approvedBy" OR NEW."approvedAt" IS DISTINCT FROM OLD."approvedAt"
    OR NEW."status" = 'draft'
  ) THEN
    RAISE EXCEPTION 'Approved guideline content is immutable; create a new version' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER approved_ai_guideline_immutable BEFORE UPDATE OR DELETE ON "AiGuideline"
FOR EACH ROW EXECUTE FUNCTION protect_approved_ai_guideline();
