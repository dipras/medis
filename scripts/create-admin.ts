import "dotenv/config";
import * as argon2 from "argon2";
import { z } from "zod";
import { Database } from "../apps/api/src/common/database";
const v = z
  .object({
    ADMIN_USERNAME: z.string().min(3),
    ADMIN_PASSWORD: z.string().min(12),
    ADMIN_NAME: z.string().min(2),
    ORGANIZATION_NAME: z.string().min(2),
  })
  .parse(process.env);
const db = new Database();
try {
  await db.$transaction(async (tx) => {
    const org = await tx.organization.create({
      data: { name: v.ORGANIZATION_NAME, kind: "recorder", demo: false },
    });
    await tx.user.create({
      data: {
        username: v.ADMIN_USERNAME,
        passwordHash: await argon2.hash(v.ADMIN_PASSWORD),
        name: v.ADMIN_NAME,
        role: "admin",
        categories: [],
        organizationId: org.id,
      },
    });
  });
  console.log(
    "Administrator teknis dibuat. Tidak ada kewenangan klinis otomatis.",
  );
} finally {
  await db.$disconnect();
}
