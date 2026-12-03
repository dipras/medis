import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { z } from "zod";
import { Database } from "../common/database";
import {
  Actor,
  AuthRequest,
  can,
  Require,
  requirePermission,
  inputRoles,
} from "../common/security";
import {
  id,
  narrative,
  paging,
  parse,
  recordSchema,
  referralSchema,
  resultSchema,
  revisionSchema,
  specimenSchema,
  text,
} from "../common/validation";
import {
  calendarAge,
  selectReference,
  localDayStart,
  refreshReferenceSnapshot,
} from "../common/references";
import { PatientsModule, PatientsService } from "./patients";
import { notifyWork } from "../common/work-notifications";
import { lockCatalog } from "../common/catalog-keys";
const detail = {
  patient: true,
  organization: true,
  assignedTo: { select: { id: true, name: true } },
  reviewer: { select: { id: true, name: true } },
  results: {
    include: {
      performer: true,
      reviews: { orderBy: { createdAt: "desc" as const } },
      specimenLinks: { include: { specimen: true } },
      notifications: true,
    },
  },
  specimens: true,
  interpretations: true,
  reports: {
    select: {
      id: true,
      version: true,
      reason: true,
      authorName: true,
      finalizedAt: true,
    },
    orderBy: { version: "desc" as const },
  },
  attachments: {
    select: {
      id: true,
      resultId: true,
      originalName: true,
      mime: true,
      size: true,
      purpose: true,
      createdAt: true,
    },
  },
};
const json = (v: unknown) => JSON.parse(JSON.stringify(v));
export function resultScope(_a: Actor, v: any = {}) {
  return {
    AND: [
      ...(v.group ? [{ snapshot: { path: ["group"], equals: v.group } }] : []),
      ...(v.categoryId
        ? [{ snapshot: { path: ["categoryId"], equals: v.categoryId } }]
        : []),
      ...(v.testId ? [{ testId: v.testId }] : []),
      ...(v.performerId ? [{ performerId: v.performerId }] : []),
      ...(v.reviewState ? [{ reviewState: v.reviewState }] : []),
    ],
  };
}
@Injectable()
export class RecordsService {
  constructor(
    public db: Database,
    private patients: PatientsService,
  ) {}
  async get(
    a: Actor,
    recordId: string,
    medical = true,
    tx: any = this.db,
    raw = false,
  ) {
    if (medical) requirePermission(a, "medical.read");
    const r = await tx.examinationRecord.findFirst({
      where: { id: parse(id, recordId), organizationId: a.organizationId },
      include: detail,
    });
    if (!r) throw new NotFoundException("Pemeriksaan tidak ditemukan");
    return medical && !raw ? this.scoped(a, r) : r;
  }
  scoped(_a: Actor, r: any) {
    // get() enforces facility isolation; the single role can see every category.
    return r;
  }
  async writable(
    a: Actor,
    recordId: string,
    revision: number,
    tx: any = this.db,
  ) {
    const r = await this.get(a, recordId, true, tx);
    if (
      r.finalizedAt ||
      ["final", "amended", "cancelled", "pending_review"].includes(r.status)
    )
      throw new ConflictException(
        "Hasil tidak dapat disunting pada status ini",
      );
    if (r.revision !== revision)
      throw new ConflictException(
        "Perubahan bersamaan terdeteksi. Muat ulang data.",
      );
    return r;
  }
  async claim(tx: any, r: any) {
    const u = await tx.examinationRecord.updateMany({
      where: { id: r.id, revision: r.revision },
      data: { revision: { increment: 1 } },
    });
    if (!u.count) throw new ConflictException("Data berubah secara bersamaan");
    if (r.status === "draft") await this.resetReviews(tx, r.id);
  }
  async resetReviews(tx: any, recordId: string) {
    await tx.testResult.updateMany({
      where: { recordId },
      data: {
        reviewState: "unreviewed",
        reviewedRevision: null,
        verifiedById: null,
        verifiedByName: null,
        verifiedAt: null,
      },
    });
  }
  search(a: Actor, input: unknown) {
    if (!can(a, "medical.read") && !can(a, "metadata.read"))
      throw new ForbiddenException();
    const v = parse(
      paging.extend({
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
      input,
    );
    const where: any = { organizationId: a.organizationId };
    if (v.status) where.status = v.status;
    else if (v.workState === "open")
      where.status = { in: ["draft", "pending_review"] };
    if (v.patientId) where.patientId = v.patientId;
    if (v.assignment === "mine") where.assignedToId = a.id;
    if (v.from || v.to)
      where.examinedAt = {
        ...(v.from
          ? { gte: localDayStart(v.from, process.env.FACILITY_TIMEZONE) }
          : {}),
        ...(v.to
          ? {
              lt: localDayStart(
                new Date(Date.parse(v.to) + 86400000)
                  .toISOString()
                  .slice(0, 10),
                process.env.FACILITY_TIMEZONE,
              ),
            }
          : {}),
      };
    if (v.q)
      where.OR = [
        { number: { contains: v.q, mode: "insensitive" } },
        { patient: { name: { contains: v.q, mode: "insensitive" } } },
        { patient: { number: { contains: v.q, mode: "insensitive" } } },
      ];
    if (v.referralType)
      where.referral = { path: ["type"], equals: v.referralType };
    if (v.group || v.categoryId || v.testId || v.performerId || v.reviewState)
      where.results = {
        some: {
          ...resultScope(a, v),
        },
      };
    return { v, where };
  }
  async list(a: Actor, input: unknown) {
    const { v, where } = this.search(a, input);
    const [items, total] = await this.db.$transaction([
      this.db.examinationRecord.findMany({
        where,
        skip: (v.page - 1) * v.limit,
        take: v.limit,
        orderBy: [{ examinedAt: "desc" }, { id: "desc" }],
        select: {
          id: true,
          number: true,
          status: true,
          examinedAt: true,
          revision: true,
          referral: true,
          patient: { select: { id: true, name: true, number: true } },
          _count: { select: { results: { where: resultScope(a) } } },
        },
      }),
      this.db.examinationRecord.count({ where }),
    ]);
    return { items, total, page: v.page, limit: v.limit };
  }
  async validateReferral(v: any) {
    if (v.senderOrganizationId)
      await this.db.organization.findUniqueOrThrow({
        where: { id: v.senderOrganizationId },
      });
    if (v.practitionerId) {
      const p = await this.db.practitioner.findUniqueOrThrow({
        where: { id: v.practitionerId },
      });
      if (v.senderOrganizationId && p.organizationId !== v.senderOrganizationId)
        throw new BadRequestException("Dokter dan fasilitas pengirim berbeda");
    }
  }
  async create(a: Actor, input: unknown) {
    const v = parse(recordSchema, input);
    const patient = await this.patients.get(a, v.patientId);
    await this.validateReferral(v.referral);
    const assigned = await this.db.user.findFirst({
      where: {
        id: v.assignedToId,
        organizationId: a.organizationId,
        active: true,
        role: { in: [...inputRoles] },
      },
    });
    if (!assigned)
      throw new BadRequestException("Pilih petugas aktif dalam fasilitas Anda");
    return this.db.$transaction(async (tx) => {
      await lockCatalog(tx);
      const panels = await tx.panelDefinition.findMany({
        where: { id: { in: v.panelIds }, active: true, deletedAt: null },
        include: { tests: true },
      });
      if (panels.length !== new Set(v.panelIds).size)
        throw new BadRequestException("Panel tidak aktif");
      const testIds = [
        ...new Set([
          ...v.testIds,
          ...panels.flatMap((p) => p.tests.map((t) => t.testId)),
        ]),
      ];
      if (!testIds.length)
        throw new BadRequestException("Pilih minimal satu tes");
      const tests = await tx.testDefinition.findMany({
        where: {
          id: { in: testIds },
          active: true,
          deletedAt: null,
          category: { active: true, deletedAt: null },
        },
        include: { category: true },
      });
      if (tests.length !== testIds.length)
        throw new BadRequestException("Tes tidak aktif");
      if (v.reviewerId)
        await this.validateDoctor(
          a,
          v.reviewerId,
          tests.map((t) => t.categoryId),
          tx,
        );
      const age = calendarAge(
        patient.birthDate,
        v.examinedAt,
        process.env.FACILITY_TIMEZONE ?? "Asia/Jakarta",
      );
      const r = await tx.examinationRecord.create({
        data: {
          patientId: v.patientId,
          organizationId: a.organizationId,
          assignedToId: v.assignedToId,
          reviewerId: v.reviewerId,
          examinedAt: new Date(v.examinedAt),
          referral: v.referral,
          clinicalInfo: v.clinicalInfo,
          referenceContext: v.referenceContext,
        },
      });
      for (const t of tests) {
        let template: any = null;
        if (t.templateId)
          template = await tx.resultTemplate.findFirst({
            where: { id: t.templateId, deletedAt: null },
          });
        const parameters = (t.parameters as any[]).map((p) =>
          selectReference(p, {
            age,
            sex: patient.sex,
            instrument: t.instrument,
            method: t.method,
            context: v.referenceContext,
          }),
        );
        const snapshot = {
          ...t,
          parameters,
          group: t.category.group,
          categoryName: t.category.name,
          template,
          ageAtExamination: age.years,
          calendarAge: age,
          patientContext: {
            birthDate: patient.birthDate.toISOString().slice(0, 10),
            sex: patient.sex,
            revision: patient.revision,
          },
        };
        await tx.testResult.create({
          data: {
            recordId: r.id,
            testId: t.id,
            snapshot: json(snapshot),
            values: parameters.map((p) => ({
              key: p.key,
              state: "unavailable",
              abnormal: false,
            })),
            performerId: a.organizationId,
          },
        });
      }
      await notifyWork(tx, r, "assigned");
      return { id: r.id, number: r.number };
    });
  }
  async referral(a: Actor, recordId: string, input: unknown) {
    const v = parse(
      z.strictObject({
        revision: z.number().int().min(0),
        referral: referralSchema,
        clinicalInfo: narrative.optional(),
      }),
      input,
    );
    await this.validateReferral(v.referral);
    return this.db.$transaction(async (tx) => {
      const r = await this.get(a, recordId, false, tx);
      if (r.status !== "draft" || r.finalizedAt)
        throw new ConflictException("Rujukan terkunci");
      if (r.revision !== v.revision)
        throw new ConflictException("Data berubah");
      await this.claim(tx, r);
      return tx.examinationRecord.update({
        where: { id: r.id },
        data: { referral: v.referral, clinicalInfo: v.clinicalInfo },
      });
    });
  }
  async validateDoctor(
    a: Actor,
    reviewerId: string,
    _categoryIds: string[],
    tx: any = this.db,
  ) {
    const doctor = await tx.user.findFirst({
      where: {
        id: reviewerId,
        organizationId: a.organizationId,
        active: true,
        role: "admin",
      },
    });
    if (!doctor)
      throw new BadRequestException(
        "Pilih petugas penilai aktif dalam fasilitas Anda",
      );
    return doctor;
  }
  async doctor(a: Actor, recordId: string, input: unknown) {
    const v = parse(
      revisionSchema.extend({ reviewerId: id.nullable(), reason: text }),
      input,
    );
    return this.db.$transaction(async (tx) => {
      const r = await this.writable(a, recordId, v.revision, tx);
      if (v.reviewerId)
        await this.validateDoctor(
          a,
          v.reviewerId,
          r.results.map((t: any) => t.snapshot.categoryId),
          tx,
        );
      await this.claim(tx, r);
      await tx.examinationRecord.update({
        where: { id: recordId },
        data: { reviewerId: v.reviewerId },
      });
      await tx.auditEvent.create({
        data: {
          userId: a.id,
          organizationId: a.organizationId,
          resourceId: recordId,
          action: "DOCTOR_ASSIGNED",
          details: {
            previousDoctorId: r.reviewerId,
            doctorId: v.reviewerId,
            reason: v.reason,
          },
        },
      });
      return { message: "Dokter pemeriksa diperbarui" };
    });
  }
  async result(a: Actor, recordId: string, resultId: string, input: unknown) {
    const v = parse(
      resultSchema.extend({ criticalContext: text.optional() }),
      input,
    );
    return this.db.$transaction(async (tx) => {
      const r = await this.writable(a, recordId, v.revision, tx);
      const t = r.results.find((x: any) => x.id === parse(id, resultId));
      if (!t) throw new NotFoundException();
      const parameters = t.snapshot.parameters as any[];
      if (new Set(v.values.map((x) => x.key)).size !== v.values.length)
        throw new BadRequestException("Parameter ganda");
      if (v.values.length !== parameters.length)
        throw new BadRequestException(
          "Seluruh parameter harus memiliki status",
        );
      for (const value of v.values) {
        const p = parameters.find((x) => x.key === value.key);
        if (!p) throw new BadRequestException("Parameter tidak dikenal");
        if (
          value.state !== "available" &&
          (value.number !== undefined ||
            value.text !== undefined ||
            value.microbiology ||
            value.serial)
        )
          throw new BadRequestException(
            "Hasil tidak tersedia tidak boleh berisi nilai",
          );
        if (value.state === "available") {
          if (p.type === "number" && value.number === undefined)
            throw new BadRequestException("Nilai angka wajib");
          if (
            ["text", "narrative", "qualitative"].includes(p.type) &&
            !value.text
          )
            throw new BadRequestException("Isi hasil wajib");
          if (
            p.type === "qualitative" &&
            p.choices?.length &&
            !p.choices.includes(value.text)
          )
            throw new BadRequestException("Kategori tidak sesuai konfigurasi");
          if (p.type === "microbiology" && !value.microbiology?.length)
            throw new BadRequestException("Tabel organisme wajib");
          if (p.type === "serial" && !value.serial?.length)
            throw new BadRequestException("Pengukuran serial wajib");
          if (
            (p.type !== "number" && value.number !== undefined) ||
            (!["text", "narrative", "qualitative"].includes(p.type) &&
              value.text !== undefined) ||
            (p.type !== "microbiology" && value.microbiology) ||
            (p.type !== "serial" && value.serial)
          )
            throw new BadRequestException(
              "Bentuk nilai tidak sesuai parameter",
            );
        }
      }
      if (v.source === "internal" && v.performerId !== a.organizationId)
        throw new BadRequestException(
          "Hasil mitra harus diberi sumber eksternal",
        );
      if (v.source === "external" && v.performerId === a.organizationId)
        throw new BadRequestException("Fasilitas mitra wajib berbeda");
      await tx.organization.findUniqueOrThrow({ where: { id: v.performerId } });
      await this.claim(tx, r);
      const result = await tx.testResult.update({
        where: { id: t.id },
        data: {
          revision: { increment: 1 },
          values: json(v.values),
          source: v.source,
          performerId: v.performerId,
          externalReportNumber: v.externalReportNumber ?? null,
          externalReportedAt: v.externalReportedAt
            ? new Date(v.externalReportedAt)
            : null,
          responsible: v.responsible ?? null,
        },
      });
      const rules = await tx.criticalRule.findMany({
        where: {
          testId: t.testId,
          organizationId: a.organizationId,
          active: true,
          approvedAt: { not: null },
          context: v.criticalContext ?? "__NONE__",
        },
      });
      for (const rule of rules) {
        const p = parameters.find((x) => x.key === rule.parameterKey);
        const value = v.values.find((x) => x.key === rule.parameterKey);
        if (
          p?.method === rule.method &&
          p?.unit === rule.unit &&
          value?.state === "available" &&
          value.number !== undefined &&
          (!value.comparator || value.comparator === "=") &&
          ((rule.low !== null && value.number < rule.low) ||
            (rule.high !== null && value.number > rule.high))
        ) {
          await tx.criticalResultNotification.upsert({
            where: { resultId_ruleId: { resultId: t.id, ruleId: rule.id } },
            create: {
              resultId: t.id,
              ruleId: rule.id,
              parameterKey: rule.parameterKey,
            },
            update: {},
          });
        }
      }
      return result;
    });
  }
  async specimen(
    a: Actor,
    recordId: string,
    input: unknown,
    specimenId?: string,
  ) {
    const v = parse(specimenSchema, input);
    return this.db.$transaction(async (tx) => {
      const r = await this.writable(a, recordId, v.revision, tx);
      if (specimenId) {
        const existing = await tx.specimen.findFirst({
          where: { id: parse(id, specimenId), recordId },
          include: { links: { include: { result: true } } },
        });
        if (!existing) throw new NotFoundException("Spesimen tidak ditemukan");
      }
      for (const rid of new Set(v.resultIds)) {
        const result = r.results.find((x: any) => x.id === rid);
        if (!result || !result.snapshot.allowedSpecimens.includes(v.type))
          throw new BadRequestException("Spesimen tidak sesuai tes");
      }
      await this.claim(tx, r);
      const { revision: _revision, resultIds, ...data } = v;
      const specimenData = {
        ...data,
        recordId,
        site: v.site ?? null,
        rejectionReason: v.rejected ? v.rejectionReason : null,
        collectedAt: new Date(v.collectedAt),
        receivedAt: v.receivedAt ? new Date(v.receivedAt) : null,
      };
      if (specimenId) {
        await tx.resultSpecimen.deleteMany({ where: { specimenId } });
        await tx.auditEvent.create({
          data: {
            organizationId: a.organizationId,
            userId: a.id,
            resourceId: specimenId,
            action: "SPECIMEN_UPDATED",
          },
        });
        return tx.specimen.update({
          where: { id: specimenId },
          data: {
            ...specimenData,
            links: {
              create: [...new Set(resultIds)].map((resultId) => ({ resultId })),
            },
          },
        });
      }
      return tx.specimen.create({
        data: {
          ...specimenData,
          links: {
            create: [...new Set(resultIds)].map((resultId) => ({ resultId })),
          },
        },
      });
    });
  }
  async note(a: Actor, recordId: string, input: unknown) {
    const v = parse(
      z.strictObject({
        revision: z.number().int().min(0),
        resultId: id.optional(),
        kind: z.enum(["interpretation", "diagnosis", "recommendation"]),
        text: narrative.min(1),
        profession: text,
        source: text,
      }),
      input,
    );
    if (v.kind === "diagnosis") requirePermission(a, "diagnosis.write");
    if (v.kind === "recommendation")
      requirePermission(a, "recommendation.write");
    return this.db.$transaction(async (tx) => {
      const r = await this.get(a, recordId, true, tx);
      if (
        r.finalizedAt ||
        !["draft", "pending_review"].includes(r.status) ||
        r.revision !== v.revision
      )
        throw new ConflictException(
          "Status atau versi berubah; catatan terkunci",
        );
      await this.claim(tx, r);
      if (v.resultId && !r.results.some((t: any) => t.id === v.resultId))
        throw new ForbiddenException("Tes di luar lingkup");
      if (r.scoped && !v.resultId)
        throw new BadRequestException("Pilih tes untuk catatan sesuai lingkup");
      const { revision: _revision, ...data } = v;
      return tx.clinicalNote.create({
        data: { ...data, recordId, authorId: a.id, authorName: a.name },
      });
    });
  }
  async transition(a: Actor, recordId: string, action: string, input: unknown) {
    const v = parse(
      revisionSchema.extend({ reason: narrative.min(1).optional() }),
      input,
    );
    return this.db.$transaction(
      async (tx) => {
        const r = await this.get(a, recordId, true, tx, true);
        if (r.revision !== v.revision)
          throw new ConflictException("Data berubah");
        if (action === "submit") {
          if (r.reviewerId)
            await this.validateDoctor(
              a,
              r.reviewerId,
              r.results.map((t: any) => t.snapshot.categoryId),
              tx,
            );
          requirePermission(a, "result.enter");
          await this.writable(a, recordId, v.revision, tx);
          await this.claim(tx, r);
          const submitted = await tx.examinationRecord.update({
            where: { id: recordId },
            data: { status: "pending_review" },
          });
          await notifyWork(tx, submitted, "submitted");
          return submitted;
        }
        if (action === "return") {
          requirePermission(a, "verify");
          if (r.status !== "pending_review")
            throw new ConflictException("Status tidak sesuai");
          if (!v.reason) throw new BadRequestException("Alasan wajib");
          await this.claim(tx, r);
          await this.resetReviews(tx, recordId);
          for (const t of r.results)
            await tx.resultReview.create({
              data: {
                resultId: t.id,
                resultRevision: t.revision,
                outcome: "returned",
                comment: v.reason,
                authorId: a.id,
                authorName: a.name,
              },
            });
          await tx.testResult.updateMany({
            where: { recordId },
            data: { reviewState: "returned" },
          });
          await tx.auditEvent.create({
            data: {
              action: "RETURN_TO_DRAFT",
              userId: a.id,
              organizationId: a.organizationId,
              resourceId: r.id,
            },
          });
          const returned = await tx.examinationRecord.update({
            where: { id: recordId },
            data: { status: "draft" },
          });
          await notifyWork(tx, returned, "returned");
          return returned;
        }
        if (action === "cancel") {
          requirePermission(a, "verify");
          if (r.finalizedAt || r.status === "cancelled")
            throw new ConflictException(
              "Laporan final tidak dapat dibatalkan langsung",
            );
          if (!v.reason) throw new BadRequestException("Alasan wajib");
          await this.claim(tx, r);
          return tx.examinationRecord.update({
            where: { id: recordId },
            data: { status: "cancelled" },
          });
        }
        if (action === "amend") {
          requirePermission(a, "verify");
          if (!r.finalizedAt || !["final", "amended"].includes(r.status))
            throw new ConflictException("Hanya laporan final dapat direvisi");
          if (!v.reason) throw new BadRequestException("Alasan revisi wajib");
          await this.claim(tx, r);
          await this.resetReviews(tx, recordId);
          for (const result of r.results)
            await tx.testResult.update({
              where: { id: result.id },
              data: {
                snapshot: json(refreshReferenceSnapshot(result.snapshot, r)),
                revision: { increment: 1 },
              },
            });
          const amended = await tx.examinationRecord.update({
            where: { id: recordId },
            data: {
              status: "draft",
              finalizedAt: null,
              amendmentReason: v.reason,
              amendmentAuthor: a.id,
            },
          });
          await notifyWork(tx, amended, "assigned");
          return amended;
        }
        if (action !== "finalize") throw new BadRequestException();
        requirePermission(a, "verify");
        if (r.status !== "pending_review" || r.finalizedAt)
          throw new ConflictException("Kirim untuk ditinjau terlebih dahulu");
        for (const t of r.results) {
          this.validateResult(r, t);
          if (
            t.reviewState !== "approved" ||
            t.reviewedRevision !== t.revision
          ) {
            await this.approveResult(tx, a, t);
            t.reviewState = "approved";
            t.reviewedRevision = t.revision;
            t.verifiedById = a.id;
            t.verifiedByName = a.name;
            t.verifiedAt = new Date();
          }
        }
        await this.claim(tx, r);
        const version = r.reports.length + 1;
        const finalizedAt = new Date();
        const status = version > 1 ? "amended" : "final";
        const finalized = await tx.examinationRecord.update({
          where: { id: recordId },
          data: { status, finalizedAt },
        });
        await notifyWork(tx, finalized, "finalized");
        const snapshot = await this.snapshot(r, tx);
        snapshot.status = status;
        snapshot.version = version;
        snapshot.finalizedAt = finalizedAt.toISOString();
        snapshot.authorName = a.name;
        snapshot.authorId = a.id;
        const report = await tx.reportVersion.create({
          data: {
            recordId,
            version,
            snapshot: json(snapshot),
            reason: r.amendmentReason,
            authorId: a.id,
            authorName: a.name,
            finalizedAt,
          },
        });
        await tx.auditEvent.create({
          data: {
            action: version > 1 ? "AMEND_FINALIZED" : "FINALIZED",
            userId: a.id,
            organizationId: a.organizationId,
            resourceId: report.id,
          },
        });
        return { ...report, snapshot: this.scoped(a, report.snapshot) };
      },
      { timeout: 15000 },
    );
  }
  validateResult(r: any, t: any) {
    if (
      t.source === "external" &&
      !r.attachments.some(
        (f: any) => f.resultId === t.id && f.purpose === "external_original",
      )
    )
      throw new BadRequestException(
        "Dokumen asli laporan mitra wajib dilampirkan",
      );
    if (
      t.source === "internal" &&
      t.values.some((v: any) => v.state === "available") &&
      t.snapshot.allowedSpecimens.length &&
      (!t.specimenLinks.length ||
        t.specimenLinks.every(
          (l: any) => l.specimen.rejected || !l.specimen.receivedAt,
        ))
    )
      throw new BadRequestException(
        "Spesimen diterima diperlukan untuk hasil laboratorium tersedia",
      );
    if (t.notifications.some((n: any) => !n.acknowledgedAt))
      throw new BadRequestException(
        "Pemberitahuan hasil kritis belum dikonfirmasi",
      );
  }
  async approveResult(tx: any, a: Actor, t: any, comment?: string) {
    await tx.testResult.update({
      where: { id: t.id },
      data: {
        reviewState: "approved",
        reviewedRevision: t.revision,
        verifiedById: a.id,
        verifiedByName: a.name,
        verifiedAt: new Date(),
      },
    });
    await tx.resultReview.create({
      data: {
        resultId: t.id,
        resultRevision: t.revision,
        outcome: "approved",
        comment,
        authorId: a.id,
        authorName: a.name,
      },
    });
  }
  async review(a: Actor, recordId: string, resultId: string, input: unknown) {
    const v = parse(
      revisionSchema.extend({
        outcome: z.enum(["approved", "returned"]),
        comment: narrative.min(1).optional(),
      }),
      input,
    );
    requirePermission(a, "verify");
    return this.db.$transaction(async (tx) => {
      const r = await this.get(a, recordId, true, tx);
      if (
        r.status !== "pending_review" ||
        r.finalizedAt ||
        r.revision !== v.revision
      )
        throw new ConflictException("Status atau versi berubah");
      const t = r.results.find((x: any) => x.id === parse(id, resultId));
      if (!t) throw new NotFoundException("Tes tidak ditemukan");
      await this.claim(tx, r);
      if (v.outcome === "approved") {
        this.validateResult(r, t);
        await this.approveResult(tx, a, t, v.comment);
      } else {
        if (!v.comment)
          throw new BadRequestException("Alasan pengembalian wajib");
        await tx.resultReview.create({
          data: {
            resultId: t.id,
            resultRevision: t.revision,
            outcome: "returned",
            comment: v.comment,
            authorId: a.id,
            authorName: a.name,
          },
        });
        await this.resetReviews(tx, recordId);
        await tx.testResult.update({
          where: { id: t.id },
          data: { reviewState: "returned" },
        });
        const returned = await tx.examinationRecord.update({
          where: { id: recordId },
          data: { status: "draft" },
        });
        await notifyWork(tx, returned, "returned");
      }
      return { status: v.outcome };
    });
  }
  async snapshot(r: any, tx: any = this.db) {
    const referral = { ...r.referral };
    if (referral.senderOrganizationId)
      referral.senderOrganization = await tx.organization.findUnique({
        where: { id: referral.senderOrganizationId },
      });
    if (referral.practitionerId)
      referral.practitioner = await tx.practitioner.findUnique({
        where: { id: referral.practitionerId },
      });
    return json({ ...r, reports: undefined, referral });
  }
  async notify(
    a: Actor,
    recordId: string,
    notificationId: string,
    input: unknown,
  ) {
    const v = parse(
      z.strictObject({
        revision: z.number().int().min(0),
        recipient: text,
        communicationMethod: text,
        notifiedAt: z.iso.datetime({ offset: true }),
        confirmation: text,
      }),
      input,
    );
    return this.db.$transaction(async (tx) => {
      const r = await this.get(a, recordId, true, tx);
      if (r.finalizedAt || r.status === "cancelled")
        throw new ConflictException("Pemeriksaan terkunci");
      if (r.revision !== v.revision)
        throw new ConflictException("Data berubah");
      const n = r.results
        .flatMap((t: any) => t.notifications)
        .find((x: any) => x.id === notificationId);
      if (!n) throw new NotFoundException();
      await this.claim(tx, r);
      const { revision: _revision, ...data } = v;
      return tx.criticalResultNotification.update({
        where: { id: n.id },
        data: {
          ...data,
          notifiedAt: new Date(data.notifiedAt),
          acknowledgedAt: new Date(),
          staffId: a.id,
        },
      });
    });
  }
}
@ApiTags("Pemeriksaan, spesimen dan hasil")
@Controller("records")
export class RecordsController {
  constructor(private service: RecordsService) {}
  @Post("search") search(@Req() r: AuthRequest, @Body() q: unknown) {
    return this.service.list(r.actor, q);
  }
  @Get() list(@Req() r: AuthRequest, @Query() q: unknown) {
    return this.service.list(r.actor, q);
  }
  @Require("medical.read") @Get(":id") get(
    @Req() r: AuthRequest,
    @Param("id") p: string,
  ) {
    return this.service.get(r.actor, p);
  }
  @Require("metadata.read") @Get(":id/metadata") async metadata(
    @Req() r: AuthRequest,
    @Param("id") p: string,
  ) {
    const v = await this.service.get(r.actor, p, false);
    return {
      id: v.id,
      number: v.number,
      patient: v.patient,
      referral: v.referral,
      revision: v.revision,
      status: v.status,
      examinedAt: v.examinedAt,
      createdAt: v.createdAt,
      assignedToId: v.assignedToId,
      assignedTo: v.assignedTo,
      clinicalInfo: v.clinicalInfo,
      attachments: v.attachments.filter((f: any) => f.purpose === "referral"),
    };
  }
  @Require("record.create") @Post() create(
    @Req() r: AuthRequest,
    @Body() b: unknown,
  ) {
    return this.service.create(r.actor, b);
  }
  @Require("record.create") @Patch(":id/referral") referral(
    @Req() r: AuthRequest,
    @Param("id") p: string,
    @Body() b: unknown,
  ) {
    return this.service.referral(r.actor, p, b);
  }
  @Require("result.enter") @Patch(":id/results/:resultId") result(
    @Req() r: AuthRequest,
    @Param("id") p: string,
    @Param("resultId") t: string,
    @Body() b: unknown,
  ) {
    return this.service.result(r.actor, p, t, b);
  }
  @Require("result.enter") @Patch(":id/doctor") doctor(
    @Req() r: AuthRequest,
    @Param("id") p: string,
    @Body() b: unknown,
  ) {
    return this.service.doctor(r.actor, p, b);
  }
  @Require("verify") @Post(":id/results/:resultId/review") review(
    @Req() r: AuthRequest,
    @Param("id") p: string,
    @Param("resultId") t: string,
    @Body() b: unknown,
  ) {
    return this.service.review(r.actor, p, t, b);
  }
  @Require("result.enter") @Post(":id/specimens") specimen(
    @Req() r: AuthRequest,
    @Param("id") p: string,
    @Body() b: unknown,
  ) {
    return this.service.specimen(r.actor, p, b);
  }
  @Require("result.enter") @Patch(":id/specimens/:specimenId") updateSpecimen(
    @Req() r: AuthRequest,
    @Param("id") p: string,
    @Param("specimenId") s: string,
    @Body() b: unknown,
  ) {
    return this.service.specimen(r.actor, p, b, s);
  }
  @Require("result.write") @Post(":id/notes") note(
    @Req() r: AuthRequest,
    @Param("id") p: string,
    @Body() b: unknown,
  ) {
    return this.service.note(r.actor, p, b);
  }
  @Post(":id/actions/:action") action(
    @Req() r: AuthRequest,
    @Param("id") p: string,
    @Param("action") action: string,
    @Body() b: unknown,
  ) {
    return this.service.transition(r.actor, p, action, b);
  }
  @Require("result.write") @Post(":id/critical/:notificationId") notify(
    @Req() r: AuthRequest,
    @Param("id") p: string,
    @Param("notificationId") n: string,
    @Body() b: unknown,
  ) {
    return this.service.notify(r.actor, p, n, b);
  }
}
@Module({
  imports: [PatientsModule],
  controllers: [RecordsController],
  providers: [RecordsService],
  exports: [RecordsService],
})
export class RecordsModule {}
