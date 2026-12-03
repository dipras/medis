import "dotenv/config";
import { Database } from "../apps/api/src/common/database";

// Historical account names exercise separate identities, all with the same role.
// Never provision these fixtures into the application database.
if (!new URL(process.env.DATABASE_URL!).pathname.endsWith("_test"))
  throw new Error("Fixtures hanya boleh ditambahkan ke database _test");
const db = new Database();
async function prepare() {
  try {
    const admin = await db.user.findUniqueOrThrow({
      where: { username: "DEMO.admin" },
    });
    for (const name of [
      "admin_nurse",
      "registration",
      "operator",
      "verifier",
      "doctor",
      "nurse",
      "auditor",
    ])
      await db.user.upsert({
        where: { username: "DEMO." + name },
        create: {
          username: "DEMO." + name,
          name: name === "doctor" ? "Dokter - DEMO" : "Petugas uji " + name,
          role: "admin",
          categories: [],
          organizationId: admin.organizationId,
          passwordHash: admin.passwordHash,
        },
        update: {
          role: "admin",
          passwordHash: admin.passwordHash,
          active: true,
        },
      });
  } finally {
    await db.$disconnect();
  }
}
prepare().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
