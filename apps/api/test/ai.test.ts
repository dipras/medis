import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createServer, Server } from "node:http";
import { randomUUID } from "node:crypto";
import { INestApplication } from "@nestjs/common";
import { createApp } from "../src/main";
import { Database } from "../src/common/database";
import {
  AiRecord,
  assessRecord,
  guidelineDigest,
  retrieveGuidelines,
} from "../src/common/ai-clinical";
import { localAiConfig } from "../src/common/local-llm";

test("AI rules: zero, censored values, missing data and critical/specimen/external checks", () => {
  const record = {
    id: "record",
    revision: 1,
    status: "draft",
    finalizedAt: null,
    attachments: [],
    results: [
      {
        id: "result",
        source: "internal",
        snapshot: {
          name: "DEMO test",
          code: "DEMO",
          categoryId: "cat",
          group: "laboratory",
          allowedSpecimens: ["blood"],
          parameters: [
            {
              key: "zero",
              name: "DEMO zero",
              type: "number",
              unit: "DEMO",
              reference: { kind: "numeric", low: 0, high: 1 },
            },
            {
              key: "censored",
              name: "DEMO censored",
              type: "number",
              reference: { kind: "numeric", low: 0, high: 10 },
            },
            {
              key: "missing",
              name: "DEMO missing",
              type: "number",
              reference: { kind: "na" },
            },
          ],
        },
        values: [
          { key: "zero", state: "available", number: 0 },
          { key: "censored", state: "available", number: 2, comparator: ">" },
        ],
        specimenLinks: [],
        notifications: [{ acknowledgedAt: null }],
      },
    ],
  } as AiRecord;
  const result = assessRecord(record);
  assert.equal(result.facts[0].value, "= 0");
  assert.equal(result.facts[0].assessment, "within");
  assert.equal(result.facts[1].assessment, "unassessed");
  assert.equal(result.facts[2].assessment, "missing");
  assert.ok(result.checks.some((c) => c.code === "CRITICAL_UNACKNOWLEDGED"));
  assert.ok(result.checks.some((c) => c.code === "SPECIMEN_REQUIRED"));
  record.results[0].source = "external";
  assert.ok(
    assessRecord(record).checks.some((c) => c.code === "ORIGINAL_REQUIRED"),
  );
});
test("Local RAG respects category scope and fingerprints document content consistently", () => {
  const doc = {
    id: "doc",
    code: "SOP-DEMO",
    title: "Hemoglobin DEMO",
    version: 1,
    reference: "SOP sintetis",
    content: "Hemoglobin DEMO dipakai hanya untuk pengujian pencarian dokumen.",
    categoryIds: ["cat"],
  };
  assert.equal(retrieveGuidelines([doc], "hemoglobin", ["other"]).length, 0);
  assert.equal(retrieveGuidelines([doc], "unrelated", ["cat"]).length, 0);
  const sources = retrieveGuidelines(
    [{ ...doc, status: "approved" } as typeof doc],
    "hemoglobin",
    ["cat"],
  );
  assert.equal(sources.length, 1);
  assert.equal(sources[0].digest, guidelineDigest(doc));
  assert.equal(
    retrieveGuidelines(
      [{ ...doc, code: "DEMO-AI-UI-1234567" }],
      "Penanda A DEMO-LOCAL-AI-7654321",
      ["cat"],
    ).length,
    0,
  );
});
test("Local model configuration rejects external endpoints, redirects and cloud model names", () => {
  const oldUrl = process.env.AI_OLLAMA_URL,
    oldModel = process.env.AI_MODEL;
  try {
    for (const url of [
      "https://example.com",
      "http://example.com:11434",
      "http://localhost:11434/other",
      "http://user:secret@localhost:11434",
    ]) {
      process.env.AI_OLLAMA_URL = url;
      assert.throws(localAiConfig);
    }
    process.env.AI_OLLAMA_URL = "http://127.0.0.1:11434";
    process.env.AI_MODEL = "qwen3:cloud";
    assert.throws(localAiConfig);
  } finally {
    if (oldUrl === undefined) delete process.env.AI_OLLAMA_URL;
    else process.env.AI_OLLAMA_URL = oldUrl;
    if (oldModel === undefined) delete process.env.AI_MODEL;
    else process.env.AI_MODEL = oldModel;
  }
});

const tag = "DEMO-AI-" + randomUUID().slice(0, 8),
  origin = process.env.APP_ORIGIN!;
let app: INestApplication,
  db: Database,
  server: Server,
  base: string,
  recordId: string;
let revision = 0,
  categoryId: string,
  guidelineId: string,
  resultId: string,
  organizationId: string;
let captured = "",
  invalidSources = false;
const sessions: Record<string, { cookie: string; csrf: string }> = {};
const previousUrl = process.env.AI_OLLAMA_URL,
  previousModel = process.env.AI_MODEL;
async function call(
  path: string,
  body?: unknown,
  method = body === undefined ? "GET" : "POST",
  key = "admin",
) {
  const response = await fetch(base + path, {
    method,
    headers: {
      Origin: origin,
      "Content-Type": "application/json",
      Cookie: sessions[key]?.cookie ?? "",
      "X-CSRF-Token": sessions[key]?.csrf ?? "",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, data: await response.json() };
}
async function ok(path: string, body?: unknown, method?: string) {
  const result = await call(path, body, method);
  assert.ok(
    result.status < 300,
    "API gagal " + path + ": " + JSON.stringify(result.data),
  );
  return result.data;
}
async function current() {
  const value = await ok("/records/" + recordId);
  revision = value.revision;
  return value;
}
async function login(username: string, key = "admin") {
  const response = await fetch(base + "/auth/login", {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ username, password: process.env.DEMO_PASSWORD }),
  });
  assert.equal(response.status, 201);
  const data = await response.json();
  sessions[key] = {
    csrf: data.csrf,
    cookie: response.headers.get("set-cookie")!.split(";")[0],
  };
  return data.user;
}
before(async () => {
  assert.match(new URL(process.env.DATABASE_URL!).pathname, /_test$/);
  server = createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    res.setHeader("Content-Type", "application/json");
    if (req.url === "/api/tags")
      return res.end(
        JSON.stringify({ models: [{ name: "test-model:local" }] }),
      );
    if (req.url === "/api/show") return res.end("{}");
    captured = body;
    const input = JSON.parse(JSON.parse(body).messages[1].content);
    res.end(
      JSON.stringify({
        done: true,
        done_reason: "stop",
        message: {
          content: JSON.stringify({
            summary: "Draf ringkasan DEMO untuk ditinjau penilai.",
            sourceIds: invalidSources
              ? ["invented-source"]
              : input.sources.map((s: { id: string }) => s.id),
          }),
        },
      }),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  process.env.AI_OLLAMA_URL =
    "http://127.0.0.1:" + (server.address() as { port: number }).port;
  process.env.AI_MODEL = "test-model:local";
  app = await createApp();
  await app.listen(0, "127.0.0.1");
  db = app.get(Database);
  base = (await app.getUrl()) + "/api";
  const user = await login("DEMO.admin");
  organizationId = user.organizationId;
  const catalog = await ok("/catalog");
  categoryId = catalog.categories[0].id;
  const definition = await ok("/catalog/tests", {
    code: tag,
    name: tag + " hemoglobin",
    categoryId,
    allowedSpecimens: [],
    parameters: [
      {
        key: "hb",
        name: "Hemoglobin DEMO",
        type: "number",
        unit: "DEMO",
        method: "",
        reference: { kind: "numeric", low: 10, high: 15 },
      },
    ],
  });
  const patient = (
    await ok("/patients", {
      name: tag + " confidential identity",
      identity: tag + "-identity",
      birthDate: "1990-01-01",
      sex: "female",
    })
  ).patient;
  const record = await ok("/records", {
    patientId: patient.id,
    assignedToId: user.id,
    examinedAt: new Date().toISOString(),
    referral: { type: "self" },
    testIds: [definition.id],
  });
  recordId = record.id;
  const detail = await current();
  resultId = detail.results[0].id;
  await ok(
    "/records/" + recordId + "/results/" + resultId,
    {
      revision,
      source: "internal",
      performerId: organizationId,
      values: [{ key: "hb", state: "available", number: 0 }],
    },
    "PATCH",
  );
  await current();
});
after(async () => {
  if (app) await app.close();
  if (server)
    await new Promise<void>((resolve) => server.close(() => resolve()));
  if (previousUrl === undefined) delete process.env.AI_OLLAMA_URL;
  else process.env.AI_OLLAMA_URL = previousUrl;
  if (previousModel === undefined) delete process.env.AI_MODEL;
  else process.env.AI_MODEL = previousModel;
});
test("SOP requires publication, versions are immutable, duplicate versions fail and draft deletion works", async () => {
  const body = {
    code: tag,
    title: "Hemoglobin DEMO SOP",
    version: 1,
    reference: "SOP sintetis untuk tes perangkat lunak",
    content:
      "Hemoglobin DEMO: cocokkan angka dan satuan dengan hasil asli. Dokumen sintetis untuk uji perangkat lunak, bukan panduan klinis.",
    categoryIds: [categoryId],
  };
  const doc = await ok("/ai/guidelines", body);
  guidelineId = doc.id;
  assert.equal((await call("/ai/guidelines", body)).status, 409);
  assert.ok(
    !(await ok("/ai/records/" + recordId + "/assessment")).sources.some(
      (s: { id: string }) => s.id === doc.id,
    ),
  );
  await ok("/ai/guidelines/" + doc.id + "/approve", { revision: 0 });
  assert.ok(
    (await ok("/ai/records/" + recordId + "/assessment")).sources.some(
      (s: { id: string }) => s.id === doc.id,
    ),
  );
  await assert.rejects(
    db.aiGuideline.update({
      where: { id: doc.id },
      data: { content: "changed" },
    }),
  );
  assert.equal(
    (await call("/ai/guidelines/" + doc.id, { revision: 1 }, "DELETE")).status,
    409,
  );
  const draft = await ok("/ai/guidelines", { ...body, version: 2 });
  assert.equal(
    (await call("/ai/guidelines/" + draft.id, { revision: 0 }, "DELETE"))
      .status,
    200,
  );
});
test("LLM structured request is local, deidentified, validated and cannot change results on generation", async () => {
  assert.equal((await ok("/ai/status")).ready, true);
  const draft = await ok("/ai/records/" + recordId + "/draft", {
    revision,
    mode: "llm",
  });
  assert.equal(draft.requiresReview, true);
  assert.match(draft.text, /= 0 DEMO/);
  assert.match(draft.text, /Uraian bantuan AI/);
  assert.ok(
    !captured.includes("confidential identity") &&
      !captured.includes(tag + "-identity") &&
      !captured.includes("1990-01-01"),
  );
  const request = JSON.parse(captured);
  assert.equal(request.stream, false);
  assert.equal(request.think, false);
  assert.equal((await current()).revision, revision);
  assert.equal(await db.clinicalNote.count({ where: { recordId } }), 0);
  invalidSources = true;
  assert.equal(
    (
      await call("/ai/records/" + recordId + "/draft", {
        revision,
        mode: "llm",
      })
    ).status,
    502,
  );
  invalidSources = false;
  const body = {
    revision,
    token: draft.token,
    reviewed: true,
    text: draft.text,
    profession: "DEMO penilai",
  };
  assert.equal(
    (
      await call("/ai/records/" + recordId + "/accept", {
        ...body,
        reviewed: false,
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await call("/ai/records/" + recordId + "/accept", {
        ...body,
        token: draft.token + "x",
      })
    ).status,
    400,
  );
  const note = await ok("/ai/records/" + recordId + "/accept", body);
  assert.equal(note.kind, "interpretation");
  assert.match(note.source, /Draf AI lokal/);
  assert.match(note.text, /Sumber pedoman/);
  assert.equal(
    (await call("/ai/records/" + recordId + "/accept", body)).status,
    409,
  );
  await current();
});
test("Stale results and retired source versions invalidate drafts; structured mode remains available", async () => {
  const draft = await ok("/ai/records/" + recordId + "/draft", {
    revision,
    mode: "structured",
  });
  await ok(
    "/records/" + recordId + "/results/" + resultId,
    {
      revision,
      source: "internal",
      performerId: organizationId,
      values: [{ key: "hb", state: "available", number: 12 }],
    },
    "PATCH",
  );
  assert.equal(
    (
      await call("/ai/records/" + recordId + "/accept", {
        revision,
        token: draft.token,
        reviewed: true,
        text: draft.text,
        profession: "DEMO",
      })
    ).status,
    409,
  );
  await current();
  const fresh = await ok("/ai/records/" + recordId + "/draft", {
    revision,
    mode: "structured",
  });
  await ok(
    "/ai/guidelines/" + guidelineId + "/retire",
    { revision: 1 },
    "PATCH",
  );
  assert.equal(
    (
      await call("/ai/records/" + recordId + "/accept", {
        revision,
        token: fresh.token,
        reviewed: true,
        text: fresh.text,
        profession: "DEMO",
      })
    ).status,
    409,
  );
  const withoutSource = await ok("/ai/records/" + recordId + "/draft", {
    revision,
    mode: "structured",
  });
  assert.equal(withoutSource.mode, "structured");
  assert.ok(!withoutSource.text.includes("confidential identity"));
});
test("AI endpoints enforce session/CSRF and facility isolation; final records stay locked", async () => {
  const anonymous = await fetch(base + "/ai/guidelines");
  assert.equal(anonymous.status, 401);
  const noCsrf = await fetch(base + "/ai/records/" + recordId + "/draft", {
    method: "POST",
    headers: {
      Origin: origin,
      "Content-Type": "application/json",
      Cookie: sessions.admin.cookie,
    },
    body: JSON.stringify({ revision, mode: "structured" }),
  });
  assert.equal(noCsrf.status, 403);
  const source = await db.user.findUniqueOrThrow({
    where: { username: "DEMO.admin" },
  });
  const org = await db.organization.create({
    data: { name: tag + " isolated", kind: "laboratory", demo: true },
  });
  await db.user.create({
    data: {
      username: tag,
      name: tag,
      passwordHash: source.passwordHash,
      organizationId: org.id,
      role: "admin",
      categories: [],
    },
  });
  await login(tag, "other");
  assert.equal(
    (
      await call(
        "/ai/records/" + recordId + "/assessment",
        undefined,
        "GET",
        "other",
      )
    ).status,
    404,
  );
  assert.equal(
    (
      await call(
        "/ai/guidelines/" + guidelineId + "/approve",
        { revision: 2 },
        "POST",
        "other",
      )
    ).status,
    404,
  );
  assert.deepEqual(
    (await call("/ai/guidelines", undefined, "GET", "other")).data,
    [],
  );
  const before = await current();
  await ok("/records/" + recordId + "/actions/submit", {
    revision: before.revision,
  });
  await current();
  await ok("/records/" + recordId + "/actions/finalize", { revision });
  await current();
  assert.equal(
    (await call("/ai/records/" + recordId + "/assessment")).status,
    409,
  );
  assert.equal(
    (
      await call("/ai/records/" + recordId + "/draft", {
        revision,
        mode: "structured",
      })
    ).status,
    409,
  );
  assert.ok(
    (await db.auditEvent.count({
      where: { resourceId: recordId, action: "AI_DRAFT_ACCEPTED" },
    })) > 0,
  );
});
