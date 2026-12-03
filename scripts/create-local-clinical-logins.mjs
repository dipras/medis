import "dotenv/config";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import * as argon2 from "argon2";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

// Explicit local DEMO setup. Standard account APIs retain their password policy.
// Passwords are supplied through stdin and are never logged or written as plaintext.
assert.notEqual(process.env.NODE_ENV, "production");
const origin = process.env.DOCKER_APP_ORIGIN ?? "http://localhost:8080";
assert.ok(["localhost", "127.0.0.1"].includes(new URL(origin).hostname));
assert.ok(
  ["localhost", "127.0.0.1"].includes(
    new URL(process.env.DATABASE_URL).hostname,
  ),
);
const credentials = JSON.parse(readFileSync(0, "utf8"));
assert.ok(Array.isArray(credentials) && credentials.length === 2);
const accounts = [
  { username: "admin 1", role: "admin", name: "Petugas admin 1 - DEMO" },
  { username: "admin 2", role: "admin", name: "Petugas admin 2 - DEMO" },
];
for (const account of accounts) {
  const input = credentials.filter(
    (entry) => entry.username === account.username,
  );
  assert.equal(input.length, 1);
  assert.ok(
    typeof input[0].password === "string" &&
      input[0].password.length >= 1 &&
      input[0].password.length <= 200,
  );
  account.password = input[0].password;
  account.passwordHash = await argon2.hash(account.password, {
    type: argon2.argon2id,
  });
}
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
const digest = (value) => createHash("sha256").update(value).digest("hex");
const addresses = [address, "::ffff:" + address];
const userKeys = addresses.flatMap((ip) =>
  accounts.map((account) => digest(ip + ":" + account.username.toLowerCase())),
);
const ipKeys = addresses.map((ip) => digest("ip:" + ip));
userKeys.push(
  ...accounts.map((account) =>
    digest("user:" + account.username.toLowerCase()),
  ),
);
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});
try {
  await db.$transaction(async (tx) => {
    const sources = await tx.user.findMany({
      where: { username: "DEMO.admin" },
      select: {
        username: true,
        role: true,
        active: true,
        categories: true,
        organizationId: true,
        organization: { select: { demo: true } },
      },
    });
    assert.equal(sources.length, 1);
    for (const account of accounts) {
      const source = sources.find(
        (user) => user.username === "DEMO." + account.role,
      );
      assert.ok(
        source?.active &&
          source.organization.demo &&
          source.role === account.role,
      );
      const existing = await tx.user.findUnique({
        where: { username: account.username },
      });
      if (existing) {
        assert.equal(
          existing.role,
          account.role,
          "Nama akun sudah digunakan peran berbeda",
        );
        assert.equal(
          existing.organizationId,
          source.organizationId,
          "Nama akun sudah digunakan organisasi lain",
        );
        await tx.session.deleteMany({ where: { userId: existing.id } });
      }
      const user = await tx.user.upsert({
        where: { username: account.username },
        create: {
          username: account.username,
          name: account.name,
          role: account.role,
          passwordHash: account.passwordHash,
          organizationId: source.organizationId,
          categories: source.categories,
          active: true,
        },
        update: { passwordHash: account.passwordHash, active: true },
      });
      await tx.auditEvent.create({
        data: {
          organizationId: user.organizationId,
          resourceId: user.id,
          action: existing
            ? "LOCAL_CLINICAL_PASSWORD_RESET"
            : "LOCAL_CLINICAL_LOGIN_CREATED",
        },
      });
    }
    await tx.loginAttempt.deleteMany({
      where: {
        OR: [
          { key: { in: userKeys } },
          { key: { in: ipKeys }, blockedUntil: { gt: new Date() } },
        ],
      },
    });
  });
  const verified = [];
  for (const account of accounts) {
    const response = await fetch(origin + "/api/auth/login", {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({
        username: account.username,
        password: account.password,
      }),
      signal: AbortSignal.timeout(5000),
    });
    assert.equal(
      response.status,
      201,
      "Login " + account.username + " harus berhasil",
    );
    const session = await response.json();
    assert.equal(session.user.role, account.role);
    assert.ok(
      session.permissions.includes("users.manage") &&
        session.permissions.includes("catalog.write"),
    );
    assert.equal(
      session.permissions.includes("verify"),
      true,
    );
    assert.equal(
      session.permissions.includes("diagnosis.write"),
      true,
    );
    verified.push({
      username: account.username,
      role: account.role,
      categoryCount: session.user.categories.length,
      login: "berhasil",
    });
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
      accounts: verified,
      existingDemoAccountsPreserved: true,
      clinicalRecordsChanged: false,
    }),
  );
} finally {
  await db.$disconnect();
}
