import "dotenv/config";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";
const require = createRequire(import.meta.url);
assert.match(
  new URL(process.env.DATABASE_URL).pathname,
  /_test$/,
  "Smoke AI hanya boleh memakai database _test",
);
process.env.AI_OLLAMA_URL ??= "http://127.0.0.1:11434";
process.env.AI_MODEL ??= "qwen3:1.7b";
const { createApp } = require("../apps/api/dist/src/main.js");
const app = await createApp();
await app.listen(0, "127.0.0.1");
const base = (await app.getUrl()) + "/api",
  origin = process.env.APP_ORIGIN;
let headers;
async function call(path, body, method = body === undefined ? "GET" : "POST") {
  const response = await fetch(base + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json();
  assert.ok(response.ok, path + ": " + JSON.stringify(data));
  return data;
}
try {
  const response = await fetch(base + "/auth/login", {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({
      username: "DEMO.admin",
      password: process.env.DEMO_PASSWORD,
    }),
  });
  assert.equal(response.status, 201);
  const session = await response.json();
  headers = {
    Origin: origin,
    "Content-Type": "application/json",
    Cookie: response.headers.get("set-cookie").split(";")[0],
    "X-CSRF-Token": session.csrf,
  };
  const status = await call("/ai/status");
  assert.equal(status.ready, true, status.message);
  const tag = "DEMO-LOCAL-AI-" + Date.now(),
    catalog = await call("/catalog");
  const categoryId = catalog.categories.find(
    (c) => c.active && c.group === "laboratory",
  ).id;
  const doc = await call("/ai/guidelines", {
    code: tag,
    title: "Penanda A DEMO: dokumentasi ringkasan",
    version: 1,
    reference: "SOP sintetis untuk uji integrasi, bukan pedoman klinis",
    content:
      "Penanda A DEMO digunakan untuk menguji ringkasan perangkat lunak. Cocokkan angka dan satuan dengan hasil asli. Ringkasan merupakan draf yang memerlukan peninjauan. Dokumen ini tidak menetapkan diagnosis atau tindakan.",
    categoryIds: [categoryId],
  });
  await call("/ai/guidelines/" + doc.id + "/approve", { revision: 0 });
  const definition = await call("/catalog/tests", {
    code: tag,
    name: "Penanda A " + tag,
    categoryId,
    allowedSpecimens: [],
    parameters: [
      {
        key: "p1",
        name: "Penanda A DEMO",
        type: "number",
        unit: "DEMO",
        method: "",
        reference: { kind: "numeric", low: 10, high: 15 },
      },
    ],
  });
  const patient = (
    await call("/patients", {
      name: tag,
      birthDate: "1990-01-01",
      sex: "female",
    })
  ).patient;
  let record = await call("/records", {
    patientId: patient.id,
    assignedToId: session.user.id,
    examinedAt: new Date().toISOString(),
    referral: { type: "self" },
    testIds: [definition.id],
  });
  record = await call("/records/" + record.id);
  await call(
    "/records/" + record.id + "/results/" + record.results[0].id,
    {
      revision: record.revision,
      source: "internal",
      performerId: session.user.organizationId,
      values: [{ key: "p1", state: "available", number: 12 }],
    },
    "PATCH",
  );
  record = await call("/records/" + record.id);
  const assessment = await call("/ai/records/" + record.id + "/assessment");
  assert.ok(assessment.sources.some((s) => s.id === doc.id));
  const started = Date.now();
  const draft = await call("/ai/records/" + record.id + "/draft", {
    revision: record.revision,
    mode: "llm",
  });
  assert.equal(draft.mode, "llm");
  assert.equal(draft.requiresReview, true);
  assert.ok(draft.text.trim().length > 10);
  assert.match(draft.text, /= 12 DEMO/);
  assert.ok(
    draft.sources.every((s) => assessment.sources.some((a) => a.id === s.id)),
  );
  const note = await call("/ai/records/" + record.id + "/accept", {
    revision: record.revision,
    token: draft.token,
    reviewed: true,
    text:
      draft.text +
      "\nDEMO: validasi integrasi otomatis, bukan penilaian klinis.",
    profession: "Pengujian perangkat lunak DEMO",
  });
  const after = await call("/records/" + record.id);
  assert.equal(after.status, "draft");
  assert.equal(after.results[0].values[0].number, 12);
  assert.equal(note.kind, "interpretation");
  const report = {
    model: draft.model,
    mode: draft.mode,
    elapsedSeconds: Math.round((Date.now() - started) / 1000),
    retrievedSources: assessment.sources.length,
    citedSources: draft.sources.length,
    originalValueUnchanged: true,
    text: draft.text,
  };
  await mkdir("artifacts/local-ai", { recursive: true });
  await writeFile(
    "artifacts/local-ai/smoke.json",
    JSON.stringify(report, null, 2),
  );
  console.log(JSON.stringify(report));
} finally {
  if (headers) await call("/auth/logout", {}).catch(() => {});
  await app.close();
}
