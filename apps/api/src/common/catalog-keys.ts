import { ConflictException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
export const masterTables = {
  categories: "Category",
  tests: "TestDefinition",
  templates: "ResultTemplate",
  panels: "PanelDefinition",
} as const;
export type MasterKind = keyof typeof masterTables;
const display = (value: string) => value.trim().replace(/\s+/g, " ");
// Serialize catalog mutations with snapshot creation so deleted/changed definitions
// cannot enter a new record between validation and persistence.
export async function lockCatalog(tx: Prisma.TransactionClient) {
  await tx.$queryRaw(
    Prisma.sql`SELECT 1 AS locked FROM (SELECT pg_advisory_xact_lock(hashtext('medis:catalog'))) AS held`,
  );
}
export async function masterKeys(
  tx: Prisma.TransactionClient,
  kind: MasterKind,
  name: string,
  code: string,
  excludedId = "",
) {
  const nameKey = display(name).toLowerCase(),
    codeKey = display(code).toLowerCase();
  for (const key of [
    kind + ":name:" + nameKey,
    kind + ":code:" + codeKey,
  ].sort())
    await tx.$queryRaw(
      Prisma.sql`SELECT 1 AS locked FROM (SELECT pg_advisory_xact_lock(hashtext(${key}))) AS held`,
    );
  const duplicates = await tx.$queryRaw<{ id: string }[]>(Prisma.sql`
    SELECT id FROM ${Prisma.raw('"' + masterTables[kind] + '"')}
    WHERE "deletedAt" IS NULL AND id <> ${excludedId} AND (
      lower(regexp_replace(btrim(name), '[[:space:]]+', ' ', 'g')) = ${nameKey}
      OR lower(regexp_replace(btrim(code), '[[:space:]]+', ' ', 'g')) = ${codeKey}
    ) LIMIT 1`);
  if (duplicates.length)
    throw new ConflictException(
      "Nama atau kode master sudah ada. Gunakan master yang tersedia atau nama/kode berbeda.",
    );
  return { name: display(name), code: display(code), nameKey, codeKey };
}
