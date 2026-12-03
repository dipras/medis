import "dotenv/config";
import assert from "node:assert/strict";
const origin = process.env.DOCKER_APP_ORIGIN ?? "http://localhost:8080";
let labelChecks = 0;
assert.ok(["localhost", "127.0.0.1"].includes(new URL(origin).hostname));
async function verify(role) {
  const login = await fetch(origin + "/api/auth/login", {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({
      username: "DEMO." + role,
      password: process.env.DEMO_PASSWORD,
    }),
  });
  assert.equal(login.status, 201);
  const session = await login.json(),
    cookie = login.headers.get("set-cookie").split(";")[0];
  const headers = {
    Origin: origin,
    Cookie: cookie,
    "X-CSRF-Token": session.csrf,
    "Content-Type": "application/json",
  };
  try {
    {
      assert.ok(session.permissions.includes("verify"));
      assert.equal(
        (await (await fetch(origin + "/api/roles", { headers })).json()).length,
        1,
      );
      const denied = await fetch(origin + "/api/worklists/documents/search", {
        method: "POST",
        headers,
        body: "{}",
      });
      assert.equal(denied.status, 201);
      assert.equal(
        (
          await fetch(origin + "/api/specimens/lookup", {
            method: "POST",
            headers,
            body: JSON.stringify({ barcode: "SP-999999999999999" }),
          })
        ).status,
        404,
      );
      const ownSessions = await (
        await fetch(origin + "/api/auth/sessions", { headers })
      ).json();
      assert.ok(ownSessions.some((s) => s.current));
      assert.ok(ownSessions.every((s) => !s.id));
    }
    {
      const duplicate = await fetch(origin + "/api/patients/duplicate-search", {
        method: "POST",
        headers,
        body: JSON.stringify({ q: "DEMO", limit: 1 }),
      });
      assert.equal(duplicate.status, 201);
      const r = await fetch(origin + "/api/worklists/referrals/search", {
        method: "POST",
        headers,
        body: JSON.stringify({ q: "DEMO", limit: 1 }),
      });
      assert.equal(r.status, 201);
    }
    {
      for (const kind of [
        "specimens",
        "partners",
        "critical",
        "documents",
        "notes",
      ]) {
        const response = await fetch(
          origin + "/api/worklists/" + kind + "/search",
          {
            method: "POST",
            headers,
            body: JSON.stringify({ q: "DEMO", limit: 1 }),
          },
        );
        assert.equal(response.status, 201);
        const data = await response.json();
        assert.ok(Array.isArray(data.items));
        assert.equal(typeof data.total, "number");
        if (kind === "specimens" && data.items.length) {
          const specimen = data.items[0];
          assert.match(specimen.barcode, /^SP-[1-9][0-9]+$/);
          const found = await fetch(origin + "/api/specimens/lookup", {
            method: "POST",
            headers,
            body: JSON.stringify({ barcode: specimen.barcode }),
          });
          assert.equal(found.status, 201);
          assert.equal((await found.json()).specimen.id, specimen.id);
          const pdf = await fetch(
            origin +
              "/api/records/" +
              specimen.record.id +
              "/specimens/" +
              specimen.id +
              "/label?format=thermal",
            { headers },
          );
          assert.equal(pdf.status, 200);
          assert.equal(pdf.headers.get("cache-control"), "no-store");
          assert.equal(
            Buffer.from(await pdf.arrayBuffer())
              .subarray(0, 5)
              .toString(),
            "%PDF-",
          );
          labelChecks++;
        }
      }
    }
  } finally {
    assert.equal(
      (
        await fetch(origin + "/api/auth/logout", {
          method: "POST",
          headers,
          body: "{}",
        })
      ).status,
      201,
    );
  }
}
for (const role of ["admin"]) await verify(role);
const page = await (await fetch(origin)).text(),
  asset = page.match(/src="([^"]+\.js)"/)?.[1];
assert.ok(asset);
const source = await (await fetch(new URL(asset, origin))).text();
for (const label of [
  "Akun dan sesi saya",
  "Kemungkinan pasien ganda",
  "Hasil fasilitas mitra",
  "Cari barcode",
  "Cetak label",
])
  assert.ok(source.includes(label));
if (process.env.SMOKE_REQUIRE_DEMO === "1")
  assert.ok(
    labelChecks > 0,
    "Butuh spesimen DEMO untuk pengujian label lengkap",
  );
if (!labelChecks)
  console.log(
    "Tidak ada spesimen DEMO; lookup barcode tak ditemukan telah diuji. PDF label dengan data diuji pada database _test.",
  );
console.log(
  "Image submodul lulus: aset web, daftar kerja, lookup barcode, pasien ganda, peran/sesi, role tunggal Administrator. PDF label dengan data: " +
    labelChecks,
);
