import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Req,
} from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import {
  createHmac,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
import { z } from "zod";
import { Database } from "../common/database";
import { Actor, AuthRequest, Require } from "../common/security";
import { id, parse, revisionSchema } from "../common/validation";
import {
  AiRecord,
  AiSource,
  assessRecord,
  digest,
  guidelineDigest,
  retrieveGuidelines,
  structuredSummary,
} from "../common/ai-clinical";
import { LocalLlm } from "../common/local-llm";
import { RecordsModule, RecordsService } from "./records";

export const aiGuidelineSchema = z.strictObject({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{2,60}$/),
  title: z.string().trim().min(3).max(200),
  version: z.number().int().min(1).max(10000),
  reference: z.string().trim().min(3).max(500),
  content: z.string().trim().min(30).max(30000),
  categoryIds: z.array(id).max(100).default([]),
});
export const aiGenerateSchema = revisionSchema
  .extend({ mode: z.enum(["structured", "llm"]) })
  .strict();
export const aiAcceptSchema = revisionSchema
  .extend({
    token: z.string().min(50).max(16000),
    reviewed: z.literal(true),
    text: z.string().trim().min(10).max(15000),
    profession: z.string().trim().min(2).max(200),
  })
  .strict();
type Ticket = {
  recordId: string;
  revision: number;
  actorId: string;
  organizationId: string;
  expires: number;
  inputHash: string;
  draftId: string;
  outputHash: string;
  model: string;
  mode: "structured" | "llm";
  sources: AiSource[];
};
@Injectable()
export class AiService {
  private readonly key = randomBytes(32);
  constructor(
    private db: Database,
    private records: RecordsService,
    private llm: LocalLlm,
  ) {}
  private async context(a: Actor, recordId: string) {
    const record = (await this.records.get(a, recordId)) as AiRecord;
    if (
      record.finalizedAt ||
      !["draft", "pending_review"].includes(record.status)
    )
      throw new ConflictException(
        "Asisten hanya tersedia untuk draf atau pemeriksaan dalam tinjauan.",
      );
    const assessment = assessRecord(record);
    const documents = await this.db.aiGuideline.findMany({
      where: { organizationId: a.organizationId, status: "approved" },
      orderBy: [{ code: "asc" }, { version: "desc" }],
    });
    const query = record.results
      .map(
        (r) =>
          r.snapshot.code +
          " " +
          r.snapshot.name +
          " " +
          r.snapshot.parameters.map((p) => p.name).join(" "),
      )
      .join(" ");
    const sources = retrieveGuidelines(
      documents,
      query,
      record.results.map((r) => r.snapshot.categoryId),
    );
    return {
      record,
      ...assessment,
      sources,
      inputHash: digest({ revision: record.revision, ...assessment }),
    };
  }
  async assessment(a: Actor, recordId: string) {
    const c = await this.context(a, recordId);
    return {
      revision: c.record.revision,
      facts: c.facts,
      checks: c.checks,
      sources: c.sources,
    };
  }
  private sign(ticket: Ticket) {
    const payload = Buffer.from(JSON.stringify(ticket)).toString("base64url");
    return (
      payload +
      "." +
      createHmac("sha256", this.key).update(payload).digest("base64url")
    );
  }
  private verify(token: string): Ticket {
    const parts = token.split(".");
    if (parts.length !== 2)
      throw new BadRequestException("Draf tidak valid; buat ulang ringkasan.");
    const expected = createHmac("sha256", this.key).update(parts[0]).digest();
    const supplied = Buffer.from(parts[1], "base64url");
    if (
      supplied.length !== expected.length ||
      !timingSafeEqual(expected, supplied)
    )
      throw new BadRequestException("Draf tidak valid; buat ulang ringkasan.");
    try {
      return JSON.parse(
        Buffer.from(parts[0], "base64url").toString(),
      ) as Ticket;
    } catch {
      throw new BadRequestException("Draf tidak valid.");
    }
  }
  async generate(a: Actor, recordId: string, input: unknown) {
    const v = parse(aiGenerateSchema, input),
      c = await this.context(a, recordId);
    if (c.record.revision !== v.revision)
      throw new ConflictException("Pemeriksaan berubah; muat ulang.");
    if (!c.facts.length)
      throw new BadRequestException(
        "Pemeriksaan belum memiliki parameter hasil.",
      );
    if (
      c.facts.length > 80 ||
      JSON.stringify({ facts: c.facts, checks: c.checks, sources: c.sources })
        .length > 14000
    )
      throw new BadRequestException(
        "Pemeriksaan terlalu besar untuk satu ringkasan. Tinjau hasil per tes.",
      );
    const generated =
      v.mode === "llm"
        ? await this.llm.generate(c.facts, c.checks, c.sources)
        : {
            summary: structuredSummary(c.facts, c.checks),
            sourceIds: c.sources.map((s) => s.id),
            model: "aturan-lokal-v1",
          };
    const fresh = await this.context(a, recordId);
    if (
      fresh.inputHash !== c.inputHash ||
      digest(fresh.sources) !== digest(c.sources)
    )
      throw new ConflictException(
        "Hasil atau pedoman berubah selama penyusunan. Buat ulang draf.",
      );
    // The model cannot omit original units, unavailable states or alerts from
    // the initial draft presented to the reviewer.
    const draftText =
      v.mode === "llm"
        ? structuredSummary(c.facts, c.checks) +
          "\n\nUraian bantuan AI (wajib ditinjau):\n" +
          generated.summary
        : generated.summary;
    if (draftText.length > 15000)
      throw new BadRequestException(
        "Ringkasan terlalu panjang untuk satu catatan. Tinjau hasil per tes.",
      );
    const ticket: Ticket = {
      // A reviewed draft retains a fingerprint of its exact initial text.
      recordId,
      revision: v.revision,
      actorId: a.id,
      organizationId: a.organizationId,
      expires: Date.now() + 30 * 60 * 1000,
      inputHash: c.inputHash,
      draftId: randomUUID(),
      outputHash: digest(draftText),
      model: generated.model,
      mode: v.mode,
      sources: c.sources.filter((s) => generated.sourceIds.includes(s.id)),
    };
    await this.db.auditEvent.create({
      data: {
        organizationId: a.organizationId,
        userId: a.id,
        resourceId: recordId,
        action: "AI_DRAFT_GENERATED",
        details: {
          draftId: ticket.draftId,
          mode: v.mode,
          model: ticket.model,
          revision: v.revision,
          inputHash: ticket.inputHash,
          outputHash: ticket.outputHash,
          guidelineIds: ticket.sources.map((s) => s.id),
        },
      },
    });
    return {
      text: draftText,
      token: this.sign(ticket),
      mode: v.mode,
      model: ticket.model,
      sources: ticket.sources,
      revision: v.revision,
      requiresReview: true,
    };
  }
  async accept(a: Actor, recordId: string, input: unknown) {
    const v = parse(aiAcceptSchema, input),
      ticket = this.verify(v.token);
    if (
      ticket.recordId !== recordId ||
      ticket.actorId !== a.id ||
      ticket.organizationId !== a.organizationId ||
      ticket.expires < Date.now() ||
      ticket.revision !== v.revision
    )
      throw new ConflictException(
        "Draf kedaluwarsa atau tidak sesuai pemeriksaan. Buat ulang.",
      );
    return this.db.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('LOCK TABLE "AiGuideline" IN SHARE MODE');
      const r = (await this.records.get(a, recordId, true, tx)) as AiRecord;
      if (
        r.finalizedAt ||
        !["draft", "pending_review"].includes(r.status) ||
        r.revision !== v.revision ||
        digest({ revision: r.revision, ...assessRecord(r) }) !==
          ticket.inputHash
      )
        throw new ConflictException("Hasil berubah; draf harus dibuat ulang.");
      for (const source of ticket.sources) {
        const doc = await tx.aiGuideline.findFirst({
          where: {
            id: source.id,
            organizationId: a.organizationId,
            status: "approved",
          },
        });
        if (!doc || guidelineDigest(doc) !== source.digest)
          throw new ConflictException("Pedoman berubah; buat ulang draf.");
      }
      await this.records.claim(tx, r);
      const citation = ticket.sources
        .map(
          (s) =>
            s.code +
            " v" +
            s.version +
            " — " +
            s.title +
            " (" +
            s.reference +
            ")",
        )
        .join("\n");
      const note = await tx.clinicalNote.create({
        data: {
          recordId,
          kind: "interpretation",
          text: v.text + (citation ? "\n\nSumber pedoman:\n" + citation : ""),
          profession: v.profession,
          authorId: a.id,
          authorName: a.name,
          source:
            ticket.mode === "llm"
              ? "Draf AI lokal (" + ticket.model + "), ditinjau penulis"
              : "Ringkasan aturan lokal, ditinjau penulis",
        },
      });
      await tx.auditEvent.create({
        data: {
          organizationId: a.organizationId,
          userId: a.id,
          resourceId: recordId,
          action: "AI_DRAFT_ACCEPTED",
          details: {
            draftId: ticket.draftId,
            noteId: note.id,
            model: ticket.model,
            originalHash: ticket.outputHash,
            reviewedHash: digest(v.text),
            guidelineIds: ticket.sources.map((s) => s.id),
          },
        },
      });
      return note;
    });
  }
  list(a: Actor) {
    return this.db.aiGuideline.findMany({
      where: { organizationId: a.organizationId },
      orderBy: [{ code: "asc" }, { version: "desc" }],
    });
  }
  async create(a: Actor, input: unknown) {
    const v = parse(aiGuidelineSchema, input);
    if (
      v.categoryIds.length &&
      (await this.db.category.count({
        where: { id: { in: [...new Set(v.categoryIds)] }, deletedAt: null },
      })) !== new Set(v.categoryIds).size
    )
      throw new BadRequestException("Kategori pedoman tidak ditemukan.");
    return this.db.$transaction(async (tx) => {
      const doc = await tx.aiGuideline.create({
        data: { ...v, organizationId: a.organizationId, createdBy: a.id },
      });
      await tx.auditEvent.create({
        data: {
          organizationId: a.organizationId,
          userId: a.id,
          resourceId: doc.id,
          action: "AI_GUIDELINE_CREATED",
          details: { code: doc.code, version: doc.version },
        },
      });
      return doc;
    });
  }
  async state(
    a: Actor,
    docId: string,
    input: unknown,
    status: "approved" | "retired",
  ) {
    const v = parse(revisionSchema.strict(), input);
    return this.db.$transaction(async (tx) => {
      // Serialize publication/retirement with acceptance to prevent stale citations.
      await tx.$executeRawUnsafe(
        'LOCK TABLE "AiGuideline" IN SHARE ROW EXCLUSIVE MODE',
      );
      const doc = await tx.aiGuideline.findFirst({
        where: { id: parse(id, docId), organizationId: a.organizationId },
      });
      if (!doc) throw new NotFoundException("Pedoman tidak ditemukan.");
      if (
        doc.revision !== v.revision ||
        (status === "approved" && doc.status !== "draft")
      )
        throw new ConflictException("Versi atau status pedoman berubah.");
      if (status === "approved") {
        const newer = await tx.aiGuideline.findFirst({
          where: {
            organizationId: a.organizationId,
            code: doc.code,
            status: "approved",
            version: { gt: doc.version },
          },
        });
        if (newer)
          throw new ConflictException(
            "Versi pedoman yang lebih baru sudah disetujui.",
          );
        await tx.aiGuideline.updateMany({
          where: {
            organizationId: a.organizationId,
            code: doc.code,
            status: "approved",
          },
          data: { status: "retired", revision: { increment: 1 } },
        });
      }
      const changed = await tx.aiGuideline.update({
        where: { id: doc.id },
        data: {
          status,
          revision: { increment: 1 },
          ...(status === "approved"
            ? { approvedBy: a.id, approvedAt: new Date() }
            : {}),
        },
      });
      await tx.auditEvent.create({
        data: {
          organizationId: a.organizationId,
          userId: a.id,
          resourceId: doc.id,
          action:
            status === "approved"
              ? "AI_GUIDELINE_APPROVED"
              : "AI_GUIDELINE_RETIRED",
          details: { code: doc.code, version: doc.version },
        },
      });
      return changed;
    });
  }
  async remove(a: Actor, docId: string, input: unknown) {
    const v = parse(revisionSchema.strict(), input);
    return this.db.$transaction(async (tx) => {
      const doc = await tx.aiGuideline.findFirst({
        where: { id: parse(id, docId), organizationId: a.organizationId },
      });
      if (!doc) throw new NotFoundException("Pedoman tidak ditemukan.");
      if (
        doc.approvedAt ||
        doc.status !== "draft" ||
        doc.revision !== v.revision
      )
        throw new ConflictException(
          "Hanya draf yang belum disetujui dapat dihapus.",
        );
      const deleted = await tx.aiGuideline.deleteMany({
        where: {
          id: doc.id,
          revision: v.revision,
          status: "draft",
          approvedAt: null,
        },
      });
      if (!deleted.count) throw new ConflictException("Pedoman berubah.");
      await tx.auditEvent.create({
        data: {
          organizationId: a.organizationId,
          userId: a.id,
          resourceId: doc.id,
          action: "AI_GUIDELINE_DELETED",
        },
      });
      return { deleted: true };
    });
  }
}
@ApiTags("AI lokal")
@Controller("ai")
export class AiController {
  constructor(
    private service: AiService,
    private llm: LocalLlm,
  ) {}
  @Require("medical.read") @Get("status") status() {
    return this.llm.status();
  }
  @Require("medical.read") @Get("records/:id/assessment") assessment(
    @Req() r: AuthRequest,
    @Param("id") p: string,
  ) {
    return this.service.assessment(r.actor, p);
  }
  @Require("medical.read") @Post("records/:id/draft") generate(
    @Req() r: AuthRequest,
    @Param("id") p: string,
    @Body() b: unknown,
  ) {
    return this.service.generate(r.actor, p, b);
  }
  @Require("result.write") @Post("records/:id/accept") accept(
    @Req() r: AuthRequest,
    @Param("id") p: string,
    @Body() b: unknown,
  ) {
    return this.service.accept(r.actor, p, b);
  }
  @Require("catalog.examinations.write") @Get("guidelines") guidelines(
    @Req() r: AuthRequest,
  ) {
    return this.service.list(r.actor);
  }
  @Require("catalog.examinations.write") @Post("guidelines") create(
    @Req() r: AuthRequest,
    @Body() b: unknown,
  ) {
    return this.service.create(r.actor, b);
  }
  @Require("catalog.examinations.write")
  @Post("guidelines/:id/approve")
  approve(@Req() r: AuthRequest, @Param("id") p: string, @Body() b: unknown) {
    return this.service.state(r.actor, p, b, "approved");
  }
  @Require("catalog.examinations.write") @Patch("guidelines/:id/retire") retire(
    @Req() r: AuthRequest,
    @Param("id") p: string,
    @Body() b: unknown,
  ) {
    return this.service.state(r.actor, p, b, "retired");
  }
  @Require("catalog.examinations.write") @Delete("guidelines/:id") remove(
    @Req() r: AuthRequest,
    @Param("id") p: string,
    @Body() b: unknown,
  ) {
    return this.service.remove(r.actor, p, b);
  }
}
@Module({
  imports: [RecordsModule],
  providers: [AiService, LocalLlm],
  controllers: [AiController],
})
export class AiModule {}
