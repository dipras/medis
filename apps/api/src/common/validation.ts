import { BadRequestException, Injectable, PipeTransform } from "@nestjs/common";
import { z } from "zod";
export function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const r = schema.safeParse(value);
  if (!r.success)
    throw new BadRequestException({
      message: "Input tidak valid",
      issues: r.error.issues.map((i) => ({
        field: i.path.join("."),
        message: i.message,
      })),
    });
  return r.data;
}
@Injectable()
export class SchemaPipe implements PipeTransform {
  constructor(private schema: z.ZodType) {}
  transform(v: unknown) {
    return parse(this.schema, v);
  }
}
export const text = z.string().trim().min(1).max(200);
export const narrative = z.string().trim().max(20000);
export const id = z.uuid();
export const timestamp = z.iso.datetime({ offset: true });
export const paging = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().max(200).optional(),
});
export const patientSchema = z.strictObject({
  name: text,
  identity: z.string().max(50).optional(),
  birthDate: z.iso.date().refine(
    (v) =>
      v <=
      new Date().toLocaleDateString("en-CA", {
        timeZone: process.env.FACILITY_TIMEZONE ?? "Asia/Jakarta",
      }),
    "Tanggal lahir di masa depan",
  ),
  sex: z.enum(["male", "female", "other", "unknown"]),
  address: narrative.optional(),
  contact: z.string().max(100).optional(),
  guardian: text.optional(),
});
export const referenceSchema = z
  .strictObject({
    kind: z.enum(["numeric", "text", "na"]).default("na"),
    low: z.number().optional(),
    high: z.number().optional(),
    text: z.string().max(500).optional(),
    ageMin: z.number().int().min(0).optional(),
    ageMax: z.number().int().min(0).optional(),
    ageUnit: z.enum(["years", "months", "weeks", "days"]).optional(),
    ageMaxExclusive: z.boolean().optional(),
    priority: z.number().int().min(0).max(1000).optional(),
    sex: z.enum(["male", "female", "other", "unknown"]).optional(),
    instrument: text.optional(),
    method: text.optional(),
    context: text.optional(),
  })
  .refine(
    (v) => v.low === undefined || v.high === undefined || v.low <= v.high,
    "Batas rujukan terbalik",
  )
  .refine(
    (v) =>
      v.ageMin === undefined || v.ageMax === undefined || v.ageMin <= v.ageMax,
    "Batas usia terbalik",
  )
  .refine(
    (v) => v.kind !== "numeric" || v.low !== undefined || v.high !== undefined,
    "Isi sedikitnya satu batas numerik",
  )
  .refine(
    (v) => v.kind !== "text" || !!v.text?.trim(),
    "Teks nilai rujukan wajib",
  );
export const parameterSchema = z.strictObject({
  key: text.regex(/^[a-zA-Z0-9_-]+$/),
  name: text,
  type: z.enum([
    "number",
    "qualitative",
    "text",
    "narrative",
    "microbiology",
    "serial",
  ]),
  unit: z.string().max(50).default(""),
  method: z.string().max(200).default(""),
  reference: referenceSchema.default({ kind: "na" }),
  references: z.array(referenceSchema).min(1).max(50).optional(),
  choices: z.array(text).max(100).optional(),
});
export const parametersSchema = z
  .array(parameterSchema)
  .min(1)
  .max(200)
  .refine(
    (a) => new Set(a.map((p) => p.key)).size === a.length,
    "Kode parameter ganda",
  );
export const testSchema = z.strictObject({
  version: z.number().int().min(1).optional(),
  code: text,
  name: text,
  categoryId: id,
  templateId: id.optional(),
  parameters: parametersSchema,
  allowedSpecimens: z.array(text).max(30).default([]),
  method: text.optional(),
  instrument: text.optional(),
  externalCode: text.optional(),
  active: z.boolean().default(true),
});
export const referralSchema = z
  .strictObject({
    type: z.enum(["self", "internal", "external"]),
    senderOrganizationId: id.optional(),
    unit: text.optional(),
    practitionerId: id.optional(),
    letterNumber: text.optional(),
    letterDate: z.iso.date().optional(),
    reason: narrative.optional(),
    complaint: narrative.optional(),
    diagnosis: narrative.optional(),
  })
  .refine(
    (v) => v.type !== "external" || !!v.senderOrganizationId,
    "Fasilitas pengirim wajib untuk rujukan eksternal",
  );
export const recordSchema = z.strictObject({
  patientId: id,
  examinedAt: timestamp,
  assignedToId: id,
  reviewerId: id.optional(),
  referral: referralSchema,
  clinicalInfo: narrative.optional(),
  referenceContext: text.optional(),
  testIds: z.array(id).max(100).default([]),
  panelIds: z.array(id).max(30).default([]),
});
export const revisionSchema = z.strictObject({
  revision: z.number().int().min(0),
});
export const specimenSchema = z
  .strictObject({
    revision: z.number().int().min(0),
    label: text,
    type: text,
    site: text.optional(),
    collectedAt: timestamp,
    receivedAt: timestamp.optional(),
    collector: text,
    condition: text,
    rejected: z.boolean().default(false),
    rejectionReason: narrative.optional(),
    resultIds: z.array(id).min(1).max(100),
  })
  .refine((v) => !v.rejected || !!v.rejectionReason, "Alasan penolakan wajib")
  .refine(
    (v) =>
      !v.receivedAt ||
      new Date(v.receivedAt).getTime() >= new Date(v.collectedAt).getTime(),
    "Penerimaan sebelum pengambilan",
  );
export const microRow = z.strictObject({
  organism: text,
  antimicrobial: text,
  mic: z.number().optional(),
  diameter: z.number().optional(),
  unit: z.string().max(50),
  interpretation: text,
  standard: text,
  standardVersion: text,
});
export const valueSchema = z.strictObject({
  key: text,
  state: z.enum(["unavailable", "not_tested", "rejected", "available"]),
  comparator: z.enum(["=", "<", ">", "<=", ">="]).optional(),
  number: z.number().finite().optional(),
  text: narrative.optional(),
  microbiology: z.array(microRow).max(200).optional(),
  serial: z
    .array(
      z.strictObject({
        time: timestamp,
        value: z.number().finite(),
        comparator: z.enum(["=", "<", ">"]).default("="),
      }),
    )
    .max(200)
    .optional(),
  abnormal: z.boolean().default(false),
});
export const resultSchema = z
  .strictObject({
    revision: z.number().int().min(0),
    values: z.array(valueSchema).max(200),
    source: z.enum(["internal", "external"]).default("internal"),
    performerId: id,
    externalReportNumber: text.optional(),
    externalReportedAt: timestamp.optional(),
    responsible: text.optional(),
  })
  .refine(
    (v) =>
      v.source !== "external" ||
      (!!v.externalReportNumber && !!v.externalReportedAt && !!v.responsible),
    "Informasi laporan eksternal belum lengkap",
  );
