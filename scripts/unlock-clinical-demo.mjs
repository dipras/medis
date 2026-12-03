import "dotenv/config";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

// Local support recovery only. Do not disable the login limiter or change passwords.
const origin = process.env.DOCKER_APP_ORIGIN ?? "http://localhost:8080";
assert.notEqual(process.env.NODE_ENV, "production");
assert.ok(["localhost", "127.0.0.1"].includes(new URL(origin).hostname));
assert.ok(
  ["localhost", "127.0.0.1"].includes(
    new URL(process.env.DATABASE_URL).hostname,
  ),
);
const address = execFileSync(
  "docker",
  [
    "inspect",
    "--format",
    "{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}",
    "medis-web-1",
  ],
  { encoding: "utf8", windowsHide: true },
).trim();
assert.match(address, /^\d{1,3}(\.\d{1,3}){3}$/);
const usernames = ["DEMO.doctor", "DEMO.nurse"];
const digest = (value) => createHash("sha256").update(value).digest("hex");
const keys = [address, "::ffff:" + address].flatMap((ip) => [
  digest("ip:" + ip),
  ...usernames.map((username) => digest(ip + ":" + username.toLowerCase())),
]);
keys.push(
  ...usernames.map((username) => digest("user:" + username.toLowerCase())),
);
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});
try {
  const users = await db.user.findMany({
    where: { username: { in: usernames } },
    select: {
      id: true,
      username: true,
      role: true,
      active: true,
      organizationId: true,
      organization: { select: { demo: true } },
    },
  });
  assert.equal(users.length, 2);
  assert.ok(
    users.every(
      (user) =>
        user.active &&
        user.organization.demo &&
        user.role === "admin" &&
        usernames.includes(user.username),
    ),
  );
  const removed = await db.$transaction(async (tx) => {
    const result = await tx.loginAttempt.deleteMany({
      where: { key: { in: keys } },
    });
    for (const user of users)
      await tx.auditEvent.create({
        data: {
          organizationId: user.organizationId,
          resourceId: user.id,
          action: "LOCAL_DEMO_LOGIN_BLOCK_RESET",
        },
      });
    return result.count;
  });
  const accounts = [];
  for (const username of usernames) {
    const response = await fetch(origin + "/api/auth/login", {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({ username, password: process.env.DEMO_PASSWORD }),
      signal: AbortSignal.timeout(5000),
    });
    assert.equal(response.status, 201, "Login " + username + " harus berhasil");
    const session = await response.json();
    accounts.push({ username, role: session.user.role, login: "berhasil" });
    const logout = await fetch(origin + "/api/auth/logout", {
      method: "POST",
      headers: {
        Origin: origin,
        "Content-Type": "application/json",
        Cookie: response.headers.get("set-cookie").split(";")[0],
        "X-CSRF-Token": session.csrf,
      },
      body: "{}",
      signal: AbortSignal.timeout(5000),
    });
    assert.ok(logout.ok, "Sesi uji harus dicabut");
  }
  console.log(
    JSON.stringify({
      limiterEntriesRemoved: removed,
      accounts,
      passwordChanged: false,
      clinicalDataChanged: false,
    }),
  );
} finally {
  await db.$disconnect();
}
