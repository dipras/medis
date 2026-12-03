ALTER TABLE "Category" ADD COLUMN "nameKey" TEXT, ADD COLUMN "codeKey" TEXT, ADD COLUMN "deletedAt" TIMESTAMP(3);
ALTER TABLE "TestDefinition" ADD COLUMN "nameKey" TEXT, ADD COLUMN "codeKey" TEXT, ADD COLUMN "deletedAt" TIMESTAMP(3);
ALTER TABLE "ResultTemplate" ADD COLUMN "nameKey" TEXT, ADD COLUMN "codeKey" TEXT, ADD COLUMN "deletedAt" TIMESTAMP(3);
ALTER TABLE "PanelDefinition" ADD COLUMN "nameKey" TEXT, ADD COLUMN "codeKey" TEXT, ADD COLUMN "deletedAt" TIMESTAMP(3);

-- Keep existing definitions and histories. Legacy duplicates retain their names;
-- one canonical key reserves each name/code and the API also checks legacy rows.
DO $$
DECLARE master_table TEXT; key_column TEXT; source_column TEXT;
BEGIN
  FOREACH master_table IN ARRAY ARRAY['Category','TestDefinition','ResultTemplate','PanelDefinition'] LOOP
    FOREACH source_column IN ARRAY ARRAY['name','code'] LOOP
      key_column := source_column || 'Key';
      EXECUTE format('WITH keys AS (SELECT id, lower(regexp_replace(btrim(%I), ''[[:space:]]+'', '' '', ''g'')) AS value, row_number() OVER (PARTITION BY lower(regexp_replace(btrim(%I), ''[[:space:]]+'', '' '', ''g'')) ORDER BY id) AS ordinal FROM %I) UPDATE %I AS target SET %I = keys.value FROM keys WHERE target.id = keys.id AND keys.ordinal = 1', source_column, source_column, master_table, master_table, key_column);
      EXECUTE format('CREATE UNIQUE INDEX %I ON %I(%I)', master_table || '_' || key_column || '_key', master_table, key_column);
    END LOOP;
  END LOOP;
END $$;

ALTER TABLE "ExaminationRecord" ADD COLUMN "reviewerId" TEXT;
CREATE INDEX "ExaminationRecord_reviewerId_status_idx" ON "ExaminationRecord"("reviewerId", "status");
ALTER TABLE "ExaminationRecord" ADD CONSTRAINT "ExaminationRecord_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
