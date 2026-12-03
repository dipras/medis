-- Unify authorization without deleting accounts, clinical records or authorship.
INSERT INTO "AuditEvent" ("id", "userId", "organizationId", "action", "resourceId", "details", "createdAt")
SELECT gen_random_uuid()::text, "id", "organizationId", 'ROLE_UNIFIED', "id",
       jsonb_build_object('previousRole', "role", 'role', 'admin'), CURRENT_TIMESTAMP
FROM "User" WHERE "role" <> 'admin';

UPDATE "User" SET "role" = 'admin';
DELETE FROM "Session";
ALTER TABLE "User" ALTER COLUMN "role" SET DEFAULT 'admin';
ALTER TABLE "User" ADD CONSTRAINT "User_single_role_check" CHECK ("role" = 'admin');
