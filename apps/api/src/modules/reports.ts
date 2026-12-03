import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Module,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { ApiConsumes, ApiTags } from "@nestjs/swagger";
import { Response } from "express";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import PDFDocument from "pdfkit";
import { z } from "zod";
import { Database } from "../common/database";
import { AuthRequest, Require, requirePermission } from "../common/security";
import { id, parse } from "../common/validation";
import { scanUpload } from "../common/scanner";
import { RecordsModule, RecordsService } from "./records";
const states: Record<string, string> = {
  unavailable: "Belum tersedia",
  not_tested: "Tidak diperiksa",
  rejected: "Sampel ditolak",
  available: "Tersedia",
};
function valueText(v: any) {
  if (v.state !== "available") return states[v.state];
  if (v.number !== undefined)
    return (v.comparator === "=" ? "" : (v.comparator ?? "")) + v.number;
  if (v.text !== undefined) return v.text;
  if (v.serial)
    return v.serial
      .map((x: any) => x.time + " : " + x.comparator + x.value)
      .join("; ");
  if (v.microbiology)
    return v.microbiology
      .map((x: any) =>
        [
          x.organism,
          x.antimicrobial,
          x.mic ?? x.diameter ?? "",
          x.unit,
          x.interpretation,
          x.standard,
          x.standardVersion,
        ].join(" | "),
      )
      .join("\n");
  return "-";
}
export function createPdf(snapshot: any): Promise<Buffer> {
  return new Promise((resolveBuffer, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margin: 44,
      info: {
        Title: "Laporan " + snapshot.number,
        Author: "LABORATORIUM MANDIRI",
      },
    });
    const chunks: Buffer[] = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolveBuffer(Buffer.concat(chunks)));
    doc.on("error", reject);
    const draft = !snapshot.finalizedAt;
    if (snapshot.scoped)
      doc
        .fontSize(10)
        .text("SALINAN TERBATAS SESUAI LINGKUP KATEGORI PENGGUNA");
    const watermark = () => {
      if (draft) {
        doc
          .save()
          .fillColor("#e2e8f0")
          .fontSize(62)
          .rotate(-35, { origin: [300, 400] })
          .text("DRAFT", 150, 360, { lineBreak: false })
          .restore();
      }
    };
    watermark();
    doc.on("pageAdded", watermark);
    const line = (label: string, value: unknown) =>
      doc
        .font("Helvetica-Bold")
        .fontSize(10)
        .fillColor("#172b40")
        .text(label + ": ", { continued: true })
        .font("Helvetica")
        .text(String(value ?? "-"));
    doc
      .font("Helvetica-Bold")
      .fontSize(19)
      .fillColor("#164e63")
      .text("LABORATORIUM MANDIRI");
    doc.fontSize(11).text("LAPORAN HASIL PEMERIKSAAN");
    doc.moveDown();
    line("Pasien", snapshot.patient.name);
    line("Nomor rekam medis", snapshot.patient.number);
    line("Tanggal lahir", snapshot.patient.birthDate?.slice(0, 10));
    line("Jenis kelamin", snapshot.patient.sex);
    line("Nomor pemeriksaan", snapshot.number);
    line("Waktu pemeriksaan", snapshot.examinedAt);
    line("Waktu input", snapshot.createdAt);
    line("Dokter pemeriksa", snapshot.reviewer?.name);
    line("Fasilitas pencatat", snapshot.organization.name);
    line(
      "Status / versi",
      snapshot.status + " / " + (snapshot.version ?? "DRAFT"),
    );
    line("Asal rujukan", snapshot.referral.type);
    line("Fasilitas pengirim", snapshot.referral.senderOrganization?.name);
    line("Poli / unit", snapshot.referral.unit);
    line("Dokter pengirim", snapshot.referral.practitioner?.name);
    line("Diagnosis rujukan", snapshot.referral.diagnosis);
    line("Informasi klinis", snapshot.clinicalInfo);
    if (snapshot.amendmentReason)
      line("Alasan revisi", snapshot.amendmentReason);
    for (const t of snapshot.results) {
      doc.moveDown();
      doc
        .font("Helvetica-Bold")
        .fontSize(12)
        .fillColor("#164e63")
        .text(t.snapshot.name);
      line("Fasilitas pelaksana", t.performer.name);
      line(
        "Verifikator tes",
        t.verifiedByName ??
          (snapshot.finalizedAt && !t.reviewState
            ? "Versi lama: pengesahan seluruh laporan oleh " +
              snapshot.authorName
            : "Belum diverifikasi"),
      );
      if (t.verifiedAt) line("Waktu verifikasi tes", t.verifiedAt);
      line(
        "Sumber",
        t.source === "external"
          ? "Disalin dari laporan mitra; verifikasi internal atas pencatatan"
          : "Pemeriksaan internal",
      );
      if (t.source === "external") {
        line("Nomor laporan eksternal", t.externalReportNumber);
        line("Tanggal laporan eksternal", t.externalReportedAt);
        line("Penanggung jawab mitra", t.responsible);
      }
      for (const v of t.values) {
        const p = t.snapshot.parameters.find((x: any) => x.key === v.key);
        line(p.name, valueText(v) + (p.unit ? " " + p.unit : ""));
        line("Metode", p.method || t.snapshot.method || "Belum dikonfigurasi");
        const ref = p.reference;
        line(
          "Nilai rujukan",
          ref.kind === "numeric"
            ? String(ref.low ?? "") + " - " + String(ref.high ?? "")
            : (ref.text ?? "Tidak berlaku / belum dikonfigurasi"),
        );
        if (v.abnormal) line("Penanda", "Abnormal (dicatat petugas)");
      }
      for (const link of t.specimenLinks ?? [])
        line(
          "Spesimen / pengambilan",
          link.specimen.label +
            " / " +
            link.specimen.type +
            " / " +
            link.specimen.collectedAt,
        );
    }
    for (const note of snapshot.interpretations ?? []) {
      doc.moveDown();
      line(
        note.kind === "diagnosis"
          ? "Diagnosis dokter"
          : note.kind === "recommendation"
            ? "Rekomendasi tindakan"
            : "Interpretasi",
        note.text,
      );
      line(
        "Penulis / profesi / sumber",
        note.authorName + " / " + note.profession + " / " + note.source,
      );
      line("Waktu catatan", note.writtenAt);
    }
    doc.moveDown();
    line("Pengesah akun internal", snapshot.authorName ?? "Belum disahkan");
    line("Waktu finalisasi", snapshot.finalizedAt);
    doc
      .fontSize(8)
      .fillColor("#475569")
      .text(
        "Pengesahan akun internal bukan tanda tangan elektronik tersertifikasi. Katalog DEMO memerlukan tinjauan sebelum penggunaan klinis.",
      );
    for (const f of snapshot.attachments ?? [])
      line("Lampiran", f.originalName + " (" + f.purpose + ")");
    doc.end();
  });
}
function detect(buffer: Buffer) {
  if (buffer.subarray(0, 5).toString() === "%PDF-") return "application/pdf";
  if (
    buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  )
    return "image/png";
  if (buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255)
    return "image/jpeg";
  if (
    buffer.subarray(0, 4).toString() === "RIFF" &&
    buffer.subarray(8, 12).toString() === "WAVE"
  )
    return "audio/wav";
  if (buffer.subarray(128, 132).toString() === "DICM")
    return "application/dicom";
  return null;
}
@ApiTags("Lampiran privat dan laporan")
@Controller("records")
export class ReportsController {
  constructor(
    private db: Database,
    private records: RecordsService,
  ) {}
  @Require("medical.read") @Get(":id/reports/:version") async version(
    @Req() r: AuthRequest,
    @Param("id") recordId: string,
    @Param("version") v: string,
  ) {
    await this.records.get(r.actor, recordId);
    const report = await this.db.reportVersion.findUnique({
      where: {
        recordId_version: {
          recordId,
          version: parse(z.coerce.number().int().min(1), v),
        },
      },
    });
    if (!report) throw new NotFoundException();
    return {
      ...report,
      snapshot: this.records.scoped(r.actor, report.snapshot),
    };
  }
  @Require("medical.read") @Get(":id/pdf") async pdf(
    @Req() r: AuthRequest,
    @Param("id") recordId: string,
    @Query("version") v: string | undefined,
    @Res() res: Response,
  ) {
    const record = await this.records.get(r.actor, recordId);
    let snapshot: any;
    if (v) {
      const report = await this.db.reportVersion.findUnique({
        where: {
          recordId_version: {
            recordId,
            version: parse(z.coerce.number().int().min(1), v),
          },
        },
      });
      if (!report) throw new NotFoundException();
      snapshot = report.snapshot;
    } else if (record.finalizedAt) {
      snapshot = (
        await this.db.reportVersion.findFirstOrThrow({
          where: { recordId },
          orderBy: { version: "desc" },
        })
      ).snapshot;
    } else snapshot = await this.records.snapshot(record);
    snapshot = this.records.scoped(r.actor, snapshot);
    const buffer = await createPdf(snapshot);
    await this.db.auditEvent.create({
      data: {
        action: "PDF_EXPORT",
        userId: r.actor.id,
        organizationId: r.actor.organizationId,
        resourceId: recordId,
      },
    });
    res
      .set({
        "Content-Type": "application/pdf",
        "Content-Disposition":
          'attachment; filename="laporan-' +
          record.number +
          "-" +
          (snapshot.version ?? "draft") +
          '.pdf"',
        "Cache-Control": "no-store",
      })
      .send(buffer);
  }
  @Post(":id/attachments")
  @ApiConsumes("multipart/form-data")
  @UseInterceptors(
    FileInterceptor("file", {
      limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 4 },
    }),
  )
  async upload(
    @Req() r: AuthRequest,
    @Param("id") recordId: string,
    @Body() b: unknown,
    @UploadedFile() file: Express.Multer.File,
  ) {
    const v = parse(
      z.strictObject({
        revision: z.coerce.number().int().min(0),
        resultId: id.optional(),
        purpose: z.enum(["support", "external_original", "referral"]),
      }),
      b,
    );
    requirePermission(
      r.actor,
      v.purpose === "referral" ? "record.create" : "result.write",
    );
    if (v.purpose === "referral" && v.resultId)
      throw new BadRequestException("Surat rujukan melekat pada pemeriksaan");
    if (!file) throw new BadRequestException("Pilih berkas");
    const mime = detect(file.buffer);
    if (!mime || mime !== file.mimetype)
      throw new BadRequestException("Jenis atau isi berkas tidak diizinkan");
    await scanUpload(file.buffer);
    const key = randomUUID();
    const folder = resolve(
      process.env.PRIVATE_STORAGE ?? "private/attachments",
    );
    await mkdir(folder, { recursive: true });
    const target = resolve(folder, key);
    try {
      return await this.db.$transaction(async (tx) => {
        const record = await this.records.writable(
          r.actor,
          recordId,
          v.revision,
          tx,
        );
        if (v.resultId && !record.results.some((x: any) => x.id === v.resultId))
          throw new BadRequestException("Hasil tidak terkait");
        if (record.scoped && !v.resultId && v.purpose !== "referral")
          throw new BadRequestException(
            "Pilih tes untuk lampiran sesuai lingkup",
          );
        if (v.purpose === "external_original" && !v.resultId)
          throw new BadRequestException("Pilih hasil mitra terkait");
        await this.records.claim(tx, record);
        await writeFile(target, file.buffer, { flag: "wx" });
        return tx.attachment.create({
          data: {
            recordId,
            resultId: v.resultId,
            storageKey: key,
            originalName: file.originalname
              .replace(/[^a-zA-Z0-9._ -]/g, "_")
              .slice(0, 150),
            mime,
            size: file.size,
            purpose: v.purpose,
            sha256: createHash("sha256").update(file.buffer).digest("hex"),
            uploaderId: r.actor.id,
          },
          select: {
            id: true,
            originalName: true,
            mime: true,
            size: true,
            purpose: true,
          },
        });
      });
    } catch (e) {
      await unlink(target).catch(() => {});
      throw e;
    }
  }
  @Get(":id/attachments/:attachmentId") async download(
    @Req() r: AuthRequest,
    @Param("id") recordId: string,
    @Param("attachmentId") attachmentId: string,
    @Res() res: Response,
  ) {
    const clinical = true;
    requirePermission(r.actor, clinical ? "medical.read" : "metadata.read");
    const visible = await this.records.get(r.actor, recordId, clinical);
    if (
      clinical &&
      !visible.attachments.some((f: any) => f.id === attachmentId)
    )
      throw new NotFoundException();
    const f = await this.db.attachment.findFirst({
      where: { id: parse(id, attachmentId), recordId },
    });
    if (!f) throw new NotFoundException();
    if (!clinical && f.purpose !== "referral")
      requirePermission(r.actor, "medical.read");
    const buffer = await readFile(
      resolve(
        process.env.PRIVATE_STORAGE ?? "private/attachments",
        f.storageKey,
      ),
    );
    await this.db.auditEvent.create({
      data: {
        action: "ATTACHMENT_DOWNLOAD",
        userId: r.actor.id,
        organizationId: r.actor.organizationId,
        resourceId: f.id,
      },
    });
    res
      .set({
        "Content-Type": f.mime,
        "Content-Disposition": 'attachment; filename="' + f.originalName + '"',
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      })
      .send(buffer);
  }
}
@ApiTags("Riwayat pasien")
@Controller("history")
export class HistoryController {
  constructor(
    private records: RecordsService,
    private db: Database,
  ) {}
  @Require("medical.read") @Get(":id") async history(
    @Req() req: AuthRequest,
    @Param("id") patientId: string,
    @Query() q: any,
  ) {
    const list = await this.records.list(req.actor, {
      ...q,
      patientId: parse(id, patientId),
    });
    const records = await Promise.all(
      list.items.map((r) => this.records.get(req.actor, r.id)),
    );
    const series: Record<string, any> = {};
    const { where, v: filters } = this.records.search(req.actor, {
      ...q,
      patientId: parse(id, patientId),
    });
    const graphRecords = await this.db.examinationRecord.findMany({
      where: { ...where, finalizedAt: { not: null } },
      select: {
        id: true,
        reports: {
          orderBy: { version: "desc" },
          take: 1,
          select: { snapshot: true },
        },
      },
    });
    for (const record of graphRecords) {
      const report = record.reports[0];
      if (!report) continue;
      const snap = this.records.scoped(req.actor, report.snapshot);
      for (const t of snap.results) {
        if (
          (filters.testId && t.testId !== filters.testId) ||
          (filters.categoryId &&
            t.snapshot.categoryId !== filters.categoryId) ||
          (filters.group && t.snapshot.group !== filters.group) ||
          (filters.performerId && t.performerId !== filters.performerId)
        )
          continue;
        for (const v of t.values) {
          if (
            v.state !== "available" ||
            v.number === undefined ||
            (v.comparator && v.comparator !== "=")
          )
            continue;
          const p = t.snapshot.parameters.find((x: any) => x.key === v.key);
          const method = p.method || t.snapshot.method;
          if (!p.unit || !method) continue;
          const key = JSON.stringify([
            t.testId,
            p.key,
            p.unit,
            method,
            t.snapshot.instrument ?? null,
            t.performerId,
            snap.referenceContext ?? null,
          ]);
          series[key] ??= {
            id: key,
            testName: t.snapshot.name,
            parameter: p.name,
            unit: p.unit,
            method,
            instrument: t.snapshot.instrument,
            performerName: t.performer.name,
            referenceContext: snap.referenceContext,
            points: [],
          };
          series[key].points.push({
            date: snap.examinedAt,
            value: v.number,
            recordId: record.id,
          });
        }
      }
    }
    return {
      ...list,
      items: records,
      series: Object.values(series).map((s: any) => ({
        ...s,
        points: s.points.sort((a: any, b: any) => a.date.localeCompare(b.date)),
      })),
    };
  }
}
@Module({
  imports: [RecordsModule],
  controllers: [ReportsController, HistoryController],
})
export class ReportsModule {}
