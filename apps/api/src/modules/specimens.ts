import {
  Body,
  Controller,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
  Res,
} from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { Response } from "express";
import PDFDocument from "pdfkit";
import bwipjs from "bwip-js";
import { z } from "zod";
import { Database } from "../common/database";
import { Actor, AuthRequest, Require } from "../common/security";
import { id, parse } from "../common/validation";
import { RecordsModule, RecordsService } from "./records";

export const barcodeLookupSchema = z.strictObject({
  barcode: z
    .string()
    .trim()
    .regex(/^SP-[1-9][0-9]{0,18}$/, "Kode barcode spesimen tidak valid"),
});
const versionSchema = z.coerce.number().int().min(1).optional();
const labelOptions = z.strictObject({
  version: versionSchema,
  format: z.enum(["a4", "thermal"]).default("a4"),
  copies: z.coerce.number().int().min(1).max(10).default(1),
});
export type SpecimenLabel = {
  recordId: string;
  recordNumber: string;
  organizationName: string;
  status: string;
  version: number | null;
  patient: { name: string; number: string; birthDate: string; sex: string };
  specimen: {
    id: string;
    barcode: string;
    label: string;
    type: string;
    collectedAt: string;
    rejected: boolean;
  };
};
export const createSpecimenBarcode = (barcode: string) =>
  bwipjs.toBuffer({
    bcid: "code128",
    text: parse(barcodeLookupSchema, { barcode }).barcode,
    scale: 3,
    height: 10,
    paddingwidth: 12,
    paddingheight: 2,
    backgroundcolor: "FFFFFF",
    includetext: false,
  });
export async function createSpecimenLabelPdf(
  label: SpecimenLabel,
  format: "a4" | "thermal",
  copies: number,
): Promise<Buffer> {
  const image = await createSpecimenBarcode(label.specimen.barcode);
  const mm = 72 / 25.4,
    width = 90 * mm,
    height = 60 * mm;
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: format === "a4" ? "A4" : [width, height],
      margin: 0,
      info: { Title: "Label spesimen", Author: "LABORATORIUM MANDIRI" },
    });
    const chunks: Buffer[] = [];
    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    for (let copy = 0; copy < copies; copy++) {
      if (format === "thermal" && copy > 0) doc.addPage();
      const x = format === "a4" ? 32 + (copy % 2) * (width + 16) : 0;
      const y = format === "a4" ? 32 + Math.floor(copy / 2) * (height + 16) : 0;
      if (format === "a4" && copy === 8) doc.addPage();
      const top = format === "a4" && copy >= 8 ? 32 : y;
      doc.save().translate(x, top);
      doc
        .rect(1, 1, width - 2, height - 2)
        .lineWidth(0.4)
        .stroke();
      const text = (value: string, at: number, size = 8, rows = 1) => {
        doc
          .font("Helvetica")
          .fontSize(size)
          .fillColor("#000000")
          .text(value, 8, at, {
            width: width - 16,
            height: rows * (size + 3),
            ellipsis: true,
          });
      };
      text(label.organizationName, 7, 7);
      const status =
        label.status === "cancelled"
          ? "DIBATALKAN"
          : label.specimen.rejected
            ? "SPESIMEN DITOLAK"
            : label.version
              ? "SALINAN VERSI " + label.version
              : "DRAF";
      doc.font("Helvetica-Bold").fontSize(9).text(status, 8, 20);
      let nameSize = 9;
      doc.font("Helvetica-Bold");
      while (
        nameSize > 6 &&
        doc
          .fontSize(nameSize)
          .heightOfString(label.patient.name, { width: width - 16 }) > 32
      )
        nameSize--;
      doc.fontSize(nameSize).text(label.patient.name, 8, 34, {
        width: width - 16,
        height: 32,
        ellipsis: true,
      });
      text("RM: " + label.patient.number, 68);
      text(
        "Lahir: " +
          label.patient.birthDate +
          " | " +
          ({
            female: "Perempuan",
            male: "Laki-laki",
            other: "Lainnya",
            unknown: "Tidak diketahui",
          }[label.patient.sex] ?? label.patient.sex),
        80,
        7,
      );
      text(label.recordNumber + " | " + label.specimen.type, 91, 7);
      text("Label: " + label.specimen.label, 102, 7);
      const time = new Intl.DateTimeFormat("id-ID", {
        dateStyle: "short",
        timeStyle: "short",
        timeZone: process.env.FACILITY_TIMEZONE ?? "Asia/Jakarta",
      }).format(new Date(label.specimen.collectedAt));
      text("Diambil: " + time, 113, 7);
      doc.image(image, 8, 124, { width: width - 16, height: 28 });
      text(label.specimen.barcode, 155, 8);
      doc.restore();
    }
    doc.end();
  });
}

@Injectable()
export class SpecimensService {
  constructor(
    private db: Database,
    private records: RecordsService,
  ) {}
  async label(
    actor: Actor,
    recordId: string,
    specimenId: string,
    version?: number,
  ): Promise<SpecimenLabel> {
    const live = await this.records.get(actor, recordId);
    let snapshot = live;
    if (version || live.finalizedAt) {
      const report = await this.db.reportVersion.findFirst({
        where: { recordId, ...(version ? { version } : {}) },
        orderBy: { version: "desc" },
      });
      if (!report) throw new NotFoundException("Versi laporan tidak ditemukan");
      snapshot = this.records.scoped(actor, report.snapshot);
    }
    const specimen = snapshot.specimens.find(
      (s: any) => s.id === parse(id, specimenId),
    );
    if (!specimen) throw new NotFoundException("Spesimen tidak ditemukan");
    // Legacy report JSON remains immutable. The stable barcode is supplemental metadata.
    const barcode =
      specimen.barcode ??
      (
        await this.db.specimen.findFirst({
          where: { id: specimen.id, recordId },
          select: { barcode: true },
        })
      )?.barcode;
    if (!barcode)
      throw new NotFoundException("Barcode spesimen tidak ditemukan");
    return {
      recordId,
      recordNumber: snapshot.number,
      organizationName: snapshot.organization.name,
      status: snapshot.status,
      version: snapshot.version ?? null,
      patient: {
        name: snapshot.patient.name,
        number: snapshot.patient.number,
        birthDate: new Date(snapshot.patient.birthDate)
          .toISOString()
          .slice(0, 10),
        sex: snapshot.patient.sex,
      },
      specimen: {
        id: specimen.id,
        barcode,
        label: specimen.label,
        type: specimen.type,
        collectedAt: new Date(specimen.collectedAt).toISOString(),
        rejected: specimen.rejected,
      },
    };
  }
}
@ApiTags("Label dan barcode spesimen")
@Controller("records")
export class SpecimenLabelsController {
  constructor(
    private db: Database,
    private service: SpecimensService,
  ) {}
  @Require("medical.read")
  @Get(":id/specimens/:specimenId/label-data")
  async data(
    @Req() r: AuthRequest,
    @Param("id") recordId: string,
    @Param("specimenId") specimenId: string,
    @Query("version") version: string | undefined,
  ) {
    return this.service.label(
      r.actor,
      recordId,
      specimenId,
      parse(versionSchema, version),
    );
  }
  @Require("medical.read") @Get(":id/specimens/:specimenId/label") async pdf(
    @Req() r: AuthRequest,
    @Param("id") recordId: string,
    @Param("specimenId") specimenId: string,
    @Query() query: unknown,
    @Res() res: Response,
  ) {
    const options = parse(labelOptions, query);
    const label = await this.service.label(
      r.actor,
      recordId,
      specimenId,
      options.version,
    );
    const pdf = await createSpecimenLabelPdf(
      label,
      options.format,
      options.copies,
    );
    await this.db.auditEvent.create({
      data: {
        action: "SPECIMEN_LABEL_EXPORT",
        userId: r.actor.id,
        organizationId: r.actor.organizationId,
        resourceId: label.specimen.id,
      },
    });
    res
      .set({
        "Content-Type": "application/pdf",
        "Content-Disposition":
          'attachment; filename="label-' + label.specimen.barcode + '.pdf"',
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      })
      .send(pdf);
  }
}
@ApiTags("Label dan barcode spesimen")
@Controller("specimens")
export class SpecimenLookupController {
  constructor(
    private db: Database,
    private records: RecordsService,
  ) {}
  @Require("medical.read") @Post("lookup") async lookup(
    @Req() req: AuthRequest,
    @Body() body: unknown,
  ) {
    const { barcode } = parse(barcodeLookupSchema, body);
    const specimen = await this.db.specimen.findFirst({
      where: {
        barcode,
        record: { organizationId: req.actor.organizationId },
      },
      select: {
        id: true,
        recordId: true,
        barcode: true,
        label: true,
        type: true,
        rejected: true,
        receivedAt: true,
      },
    });
    if (!specimen) throw new NotFoundException("Spesimen tidak ditemukan");
    const record = await this.records.get(req.actor, specimen.recordId);
    await this.db.auditEvent.create({
      data: {
        action: "SPECIMEN_BARCODE_LOOKUP",
        userId: req.actor.id,
        organizationId: req.actor.organizationId,
        resourceId: specimen.id,
      },
    });
    return {
      specimen,
      record: {
        id: record.id,
        number: record.number,
        status: record.status,
        patient: {
          name: record.patient.name,
          number: record.patient.number,
          birthDate: record.patient.birthDate,
          sex: record.patient.sex,
        },
      },
    };
  }
}
@Module({
  imports: [RecordsModule],
  controllers: [SpecimenLabelsController, SpecimenLookupController],
  providers: [SpecimensService],
})
export class SpecimensModule {}
