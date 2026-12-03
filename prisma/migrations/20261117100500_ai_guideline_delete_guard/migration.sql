CREATE OR REPLACE FUNCTION protect_approved_ai_guideline() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."approvedAt" IS NOT NULL THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'Approved guideline cannot be deleted' USING ERRCODE = '55000';
    END IF;
    IF NEW."content" IS DISTINCT FROM OLD."content"
      OR NEW."code" IS DISTINCT FROM OLD."code" OR NEW."version" IS DISTINCT FROM OLD."version"
      OR NEW."title" IS DISTINCT FROM OLD."title" OR NEW."reference" IS DISTINCT FROM OLD."reference"
      OR NEW."categoryIds" IS DISTINCT FROM OLD."categoryIds"
      OR NEW."organizationId" IS DISTINCT FROM OLD."organizationId"
      OR NEW."approvedBy" IS DISTINCT FROM OLD."approvedBy" OR NEW."approvedAt" IS DISTINCT FROM OLD."approvedAt"
      OR NEW."status" = 'draft' THEN
      RAISE EXCEPTION 'Approved guideline content is immutable; create a new version' USING ERRCODE = '55000';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
