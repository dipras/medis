import { INestApplication } from "@nestjs/common";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { z } from "zod";
import { barcodeLookupSchema } from "../modules/specimens";
import { roles } from "./security";
import {
  aiAcceptSchema,
  aiGenerateSchema,
  aiGuidelineSchema,
} from "../modules/ai";
import {
  id,
  narrative,
  paging,
  parametersSchema,
  patientSchema,
  recordSchema,
  referralSchema,
  timestamp,
  resultSchema,
  revisionSchema,
  specimenSchema,
  testSchema,
  text,
} from "./validation";
export function openApi(app: INestApplication) {
  const config = new DocumentBuilder()
    .setTitle("LABORATORIUM MANDIRI")
    .setDescription(
      "Rekam medis DEMO. Cookie HttpOnly dan token X-CSRF-Token dari login diperlukan untuk mutasi. Pencarian identitas memakai POST body.",
    )
    .setVersion("0.1.0")
    .addCookieAuth("session", { type: "apiKey", in: "cookie" }, "session")
    .build();
  const doc = SwaggerModule.createDocument(app, config);
  doc.security = [{ session: [] }];
  const schemas: Record<string, z.ZodType> = {
    AiGuideline: aiGuidelineSchema,
    Revision: revisionSchema.strict(),
    AiGenerate: aiGenerateSchema,
    AiAccept: aiAcceptSchema,
    Patient: patientSchema,
    PatientUpdate: patientSchema.extend({ revision: z.number().int().min(0) }),
    Search: paging,
    RecordSearch: paging.extend({
      status: z
        .enum(["draft", "pending_review", "final", "amended", "cancelled"])
        .optional(),
      patientId: id.optional(),
      group: z.enum(["laboratory", "radiology", "other"]).optional(),
      categoryId: id.optional(),
      testId: id.optional(),
      from: z.iso.date().optional(),
      to: z.iso.date().optional(),
      referralType: z.enum(["self", "internal", "external"]).optional(),
      performerId: id.optional(),
      assignment: z.enum(["mine"]).optional(),
      reviewState: z.enum(["unreviewed", "approved", "returned"]).optional(),
      workState: z.enum(["open"]).optional(),
    }),
    ReferralUpdate: z.strictObject({
      revision: z.number().int().min(0),
      referral: referralSchema,
      clinicalInfo: narrative.optional(),
    }),
    Assignment: z.strictObject({
      revision: z.number().int().min(0),
      assignedToId: id,
      reason: text,
    }),
    DoctorAssignment: revisionSchema.extend({
      reviewerId: id.nullable(),
      reason: text,
    }),
    MasterDelete: z.strictObject({
      version: z.number().int().min(1).optional(),
    }),
    UnlockLogin: z.strictObject({
      reason: text,
      resetCurrentNetwork: z.boolean().default(false),
    }),
    EmptyBody: z.strictObject({}),
    Notification: z.strictObject({
      revision: z.number().int().min(0),
      recipient: text,
      communicationMethod: text,
      notifiedAt: timestamp,
      confirmation: text,
    }),
    Organization: z.strictObject({
      name: text,
      kind: z.enum(["recorder", "partner", "referrer"]),
    }),
    Practitioner: z.strictObject({
      name: text,
      profession: text,
      organizationId: id,
    }),
    CriticalRule: z.strictObject({
      testId: id,
      parameterKey: text,
      low: z.number().optional(),
      high: z.number().optional(),
      unit: text,
      method: text,
      context: text,
    }),
    MasterState: z.strictObject({ name: text, active: z.boolean() }),
    TemplateUpdate: z.strictObject({
      name: text,
      fields: parametersSchema,
      version: z.number().int().min(1),
      active: z.boolean(),
    }),
    UserUpdate: z.strictObject({
      active: z.boolean(),
      role: z.enum(roles).default("admin"),
      categories: z.array(id).max(100).default([]),
      password: z.string().min(12).max(200).optional(),
    }),
    Record: recordSchema,
    Result: resultSchema.extend({ criticalContext: text.optional() }),
    Specimen: specimenSchema,
    BarcodeLookup: barcodeLookupSchema,
    Transition: revisionSchema.extend({ reason: narrative.optional() }),
    Test: testSchema,
    Category: z.strictObject({
      code: text,
      name: text,
      group: z.enum(["laboratory", "radiology", "other"]),
    }),
    Template: z.strictObject({
      code: text,
      name: text,
      fields: parametersSchema,
    }),
    Review: revisionSchema.extend({
      outcome: z.enum(["approved", "returned"]),
      comment: narrative.optional(),
    }),
    PanelUpdate: z.strictObject({
      name: text,
      active: z.boolean(),
      version: z.number().int().min(1),
      testIds: z.array(id).min(1).max(100),
    }),
    Panel: z.strictObject({
      code: text,
      name: text,
      testIds: z.array(id).min(1).max(100),
    }),
    Note: z.strictObject({
      resultId: id.optional(),
      revision: z.number().int().min(0),
      kind: z.enum(["interpretation", "diagnosis", "recommendation"]),
      text: narrative,
      profession: text,
      source: text,
    }),
    User: z.strictObject({
      username: text,
      name: text,
      password: z.string().min(12).max(200),
      role: z.enum(roles).default("admin"),
      categories: z.array(id).max(100).default([]),
    }),
  };
  schemas.WorklistSearch = (schemas.RecordSearch as z.ZodObject).extend({
    state: z.enum(["all", "pending", "completed", "rejected"]).optional(),
    purpose: z.enum(["referral", "external_original", "support"]).optional(),
    noteKind: z
      .enum(["interpretation", "diagnosis", "recommendation"])
      .optional(),
  });
  schemas.PasswordChange = z.strictObject({
    currentPassword: z.string().min(1).max(200),
    newPassword: z.string().min(12).max(200),
  });
  doc.components ??= {};
  doc.components.schemas ??= {};
  for (const [name, s] of Object.entries(schemas)) {
    const out = z.toJSONSchema(s, { io: "input" }) as any;
    delete out.$schema;
    doc.components.schemas[name] = out;
  }
  const mappings: Record<string, string> = {
    "/api/ai/guidelines:post": "AiGuideline",
    "/api/ai/guidelines/{id}/approve:post": "Revision",
    "/api/ai/guidelines/{id}/retire:patch": "Revision",
    "/api/ai/guidelines/{id}:delete": "Revision",
    "/api/ai/records/{id}/draft:post": "AiGenerate",
    "/api/ai/records/{id}/accept:post": "AiAccept",
    "/api/patients:post": "Patient",
    "/api/patients/search:post": "Search",
    "/api/patients/duplicates:post": "Patient",
    "/api/patients/duplicate-search:post": "Search",
    "/api/patients/{id}:patch": "PatientUpdate",
    "/api/records/search:post": "RecordSearch",
    "/api/assignments/search:post": "Search",
    "/api/records/{id}/assignment:patch": "Assignment",
    "/api/records/{id}/doctor:patch": "DoctorAssignment",
    "/api/catalog/categories/{id}:delete": "MasterDelete",
    "/api/catalog/tests/{id}:delete": "MasterDelete",
    "/api/catalog/templates/{id}:delete": "MasterDelete",
    "/api/catalog/panels/{id}:delete": "MasterDelete",
    "/api/users/{id}/unlock-login:post": "UnlockLogin",
    "/api/notifications/{id}/read:patch": "EmptyBody",
    "/api/records/{id}/referral:patch": "ReferralUpdate",
    "/api/records/{id}/critical/{notificationId}:post": "Notification",
    "/api/catalog/categories/{id}:patch": "MasterState",
    "/api/catalog/panels/{id}:patch": "PanelUpdate",
    "/api/catalog/templates/{id}:patch": "TemplateUpdate",
    "/api/catalog/organizations:post": "Organization",
    "/api/catalog/organizations/{id}:patch": "Organization",
    "/api/catalog/practitioners:post": "Practitioner",
    "/api/catalog/practitioners/{id}:patch": "Practitioner",
    "/api/catalog/critical-rules:post": "CriticalRule",
    "/api/users/{id}:patch": "UserUpdate",
    "/api/records:post": "Record",
    "/api/records/{id}/results/{resultId}:patch": "Result",
    "/api/records/{id}/results/{resultId}/review:post": "Review",
    "/api/records/{id}/specimens:post": "Specimen",
    "/api/records/{id}/specimens/{specimenId}:patch": "Specimen",
    "/api/worklists/{kind}/search:post": "WorklistSearch",
    "/api/specimens/lookup:post": "BarcodeLookup",
    "/api/auth/password:post": "PasswordChange",
    "/api/records/{id}/notes:post": "Note",
    "/api/records/{id}/actions/{action}:post": "Transition",
    "/api/catalog/tests:post": "Test",
    "/api/catalog/tests/{id}:patch": "Test",
    "/api/catalog/categories:post": "Category",
    "/api/catalog/templates:post": "Template",
    "/api/catalog/panels:post": "Panel",
    "/api/users:post": "User",
  };
  for (const [key, name] of Object.entries(mappings)) {
    const [path, method] = key.split(":");
    const op = (doc.paths[path] as any)?.[method];
    if (op)
      op.requestBody = {
        required: true,
        content: {
          "application/json": {
            schema: { $ref: "#/components/schemas/" + name },
          },
        },
      };
  }
  for (const [path, item] of Object.entries(doc.paths))
    for (const [method, op] of Object.entries(item ?? {})) {
      if (!["get", "post", "patch", "delete"].includes(method)) continue;
      const o = op as any;
      if (path === "/api/auth/login" || path === "/api/health") o.security = [];
      else if (method !== "get") {
        o.parameters ??= [];
        o.parameters.push({
          in: "header",
          name: "X-CSRF-Token",
          required: true,
          schema: { type: "string" },
        });
      }
      o.responses ??= {};
      o.responses["401"] = { description: "Sesi tidak valid" };
      o.responses["403"] = { description: "Kewenangan atau CSRF ditolak" };
      o.responses["409"] = { description: "Konflik versi atau nomor unik" };
      if (
        path.endsWith("/pdf") ||
        path.endsWith("/label") ||
        path.includes("/attachments/{attachmentId}")
      )
        o.responses["200"] = {
          description: "Berkas privat; Content-Disposition attachment",
          content: {
            "application/octet-stream": {
              schema: { type: "string", format: "binary" },
            },
          },
        };
    }
  const history = doc.paths["/api/history/{id}"]?.get;
  for (const suffix of ["label", "label-data"]) {
    const operation =
      doc.paths["/api/records/{id}/specimens/{specimenId}/" + suffix]?.get;
    if (!operation) continue;
    operation.parameters ??= [];
    operation.parameters = operation.parameters.filter(
      (p: any) => p.in !== "query",
    );
    operation.parameters.push({
      in: "query",
      name: "version",
      required: false,
      schema: { type: "integer", minimum: 1 },
      description:
        "Versi laporan; tanpa versi memakai laporan final terbaru atau draf.",
    });
    if (suffix === "label")
      operation.parameters.push(
        {
          in: "query",
          name: "format",
          required: false,
          schema: { type: "string", enum: ["a4", "thermal"], default: "a4" },
        },
        {
          in: "query",
          name: "copies",
          required: false,
          schema: { type: "integer", minimum: 1, maximum: 10, default: 1 },
        },
      );
  }
  if (history) {
    const shape = z.toJSONSchema(schemas.RecordSearch, { io: "input" }) as any;
    history.parameters ??= [];
    for (const [name, schema] of Object.entries(shape.properties)) {
      if (name === "q" || name === "patientId" || name === "status") continue;
      history.parameters.push({
        in: "query",
        name,
        required: false,
        schema: schema as any,
      });
    }
  }
  const upload = doc.paths["/api/records/{id}/attachments"]?.post;
  if (upload)
    upload.requestBody = {
      required: true,
      content: {
        "multipart/form-data": {
          schema: {
            type: "object",
            required: ["file", "revision", "purpose"],
            properties: {
              file: { type: "string", format: "binary" },
              revision: { type: "integer" },
              purpose: {
                type: "string",
                enum: ["support", "referral", "external_original"],
              },
              resultId: { type: "string", format: "uuid" },
            },
          },
        },
      },
    };
  return doc;
}
