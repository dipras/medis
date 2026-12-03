import "dotenv/config";
import assert from "node:assert/strict";
const origin = process.env.DOCKER_APP_ORIGIN ?? "http://localhost:8080";
assert.ok(["localhost", "127.0.0.1"].includes(new URL(origin).hostname));
const sessions = {};
async function login(role) {
  const response = await fetch(origin + "/api/auth/login", {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({
      username: "DEMO." + role,
      password: process.env.DEMO_PASSWORD,
    }),
  });
  assert.equal(response.status, 201);
  const data = await response.json();
  assert.equal(data.user.role, "admin");
  sessions[role] = {
    data,
    headers: {
      Origin: origin,
      Cookie: response.headers.get("set-cookie").split(";")[0],
      "X-CSRF-Token": data.csrf,
      "Content-Type": "application/json",
    },
  };
}
async function call(role, path, body) {
  const response = await fetch(origin + "/api" + path, {
    headers: sessions[role].headers,
    method: body === undefined ? "GET" : "POST",
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, data: await response.json() };
}
try {
  await login("admin");
  sessions.doctor = sessions.admin;
  sessions.nurse = sessions.admin;
  assert.ok(sessions.doctor.data.permissions.includes("verify"));
  assert.ok(sessions.doctor.data.permissions.includes("result.enter"));
  assert.ok(sessions.nurse.data.permissions.includes("result.enter"));
  assert.ok(
    sessions.nurse.data.permissions.includes("catalog.examinations.write"),
  );
  assert.ok(
    sessions.admin.data.permissions.includes("catalog.examinations.write"),
  );
  assert.ok(
    sessions.doctor.data.permissions.includes("catalog.examinations.write"),
  );
  assert.ok(sessions.nurse.data.permissions.includes("catalog.write"));
  assert.ok(sessions.nurse.data.permissions.includes("verify"));
  assert.ok(sessions.nurse.data.permissions.includes("diagnosis.write"));
  assert.ok(sessions.admin.data.permissions.includes("medical.read"));
  const staff = await call("admin", "/staff");
  assert.equal(staff.status, 200);
  for (const role of ["doctor", "nurse"])
    assert.ok(
      staff.data.some(
        (u) => u.id === sessions[role].data.user.id && u.role === "admin",
      ),
    );
  const search = await call("doctor", "/records/search", {
    q: "DEMO",
    limit: 1,
  });
  assert.equal(search.status, 201);
  for (const role of ["doctor", "nurse"]) {
    const summary = await call(role, "/summary");
    assert.equal(summary.status, 200);
    const expected = ["patients", "draft", "pending", "final"];
    assert.deepEqual(Object.keys(summary.data).sort(), expected.sort());
    for (const value of Object.values(summary.data))
      assert.ok(Number.isInteger(value) && value >= 0);
    for (const [key, filter] of [
      [
        role === "nurse" ? "draft" : "final",
        { status: role === "nurse" ? "draft" : "final" },
      ],
      ["pending", { status: "pending_review" }],
      ["draft", { status: "draft" }],
    ]) {
      const list = await call(role, "/records/search", {
        ...filter,
        limit: 1,
      });
      assert.equal(list.status, 201);
      const amended =
        key === "final"
          ? await call(role, "/records/search", { status: "amended", limit: 1 })
          : null;
      assert.equal(
        summary.data[key],
        list.data.total + (amended?.data.total ?? 0),
      );
    }
    const list = await call(
      role,
      "/worklists/" + (role === "nurse" ? "specimens" : "critical") + "/search",
      {
        ...(role === "nurse" ? { assignment: "mine" } : {}),
        ...(role === "nurse" ? { status: "draft" } : { workState: "open" }),
        state: "pending",
        limit: 1,
      },
    );
    assert.equal(list.status, 201);
    assert.ok(Number.isInteger(list.data.total));
  }
  const users = await call("nurse", "/users");
  assert.equal(users.status, 200);
  assert.ok(users.data.every((user) => user.role === "admin"));
  const document = await (await fetch(origin + "/api/docs-json")).json();
  for (const schema of ["User", "UserUpdate"])
    assert.deepEqual(document.components.schemas[schema].properties.role.enum, [
      "admin",
    ]);
  assert.ok(
    document.components.schemas.Note.properties.kind.enum.includes(
      "recommendation",
    ),
  );
  assert.ok(document.paths["/api/records/{id}/doctor"].patch.requestBody);
  for (const kind of ["categories", "tests", "templates", "panels"]) {
    const endpoint = document.paths[`/api/catalog/${kind}/{id}`].delete;
    assert.ok(endpoint.requestBody);
    assert.ok(
      endpoint.parameters.some(
        (item) => item.name === "X-CSRF-Token" && item.required,
      ),
    );
  }
  const html = await (await fetch(origin)).text(),
    asset = html.match(/src="([^"]+\.js)"/)?.[1];
  assert.ok(asset);
  const source = await (await fetch(new URL(asset, origin))).text();
  assert.ok(source.includes("Administrator"));
  assert.ok(!source.includes("submodule-nav"));
  for (const label of [
    "Ringkasan",
    "Tampilkan",
    "Pengguna dan Pengaturan",
    "Petugas penilai",
    "Hapus submodul",
    "Rekomendasi tindakan",
    "Pencatatan Pemeriksaan",
    "Verifikasi",
    "Interpretasi dan diagnosis",
    "Master Data",
    "Tes darah",
    "Laboratorium lainnya",
    "Tes penunjang",
  ])
    assert.ok(source.includes(label));
  for (const role of ["doctor", "nurse"]) {
    const notices = await call(role, "/notifications");
    assert.equal(notices.status, 200);
    assert.ok(Number.isInteger(notices.data.unread));
  }
  console.log(
    "Image lokal lulus: satu peran Administrator, ringkasan fasilitas, penugasan petugas, menu/dropdown, seluruh izin klinis/administrasi dan OpenAPI.",
  );
} finally {
  await call("admin", "/auth/logout", {});
}
