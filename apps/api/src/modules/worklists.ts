import {
  Body,
  Controller,
  Module,
  Param,
  Post,
  Req,
  BadRequestException,
} from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { z } from "zod";
import { Database } from "../common/database";
import { AuthRequest, requirePermission } from "../common/security";
import { parse } from "../common/validation";
import { RecordsModule, RecordsService, resultScope } from "./records";
export const worklistKinds = [
  "referrals",
  "specimens",
  "partners",
  "critical",
  "documents",
  "notes",
] as const;
const extras = z.object({
  state: z.enum(["all", "pending", "completed", "rejected"]).default("all"),
  purpose: z.enum(["referral", "external_original", "support"]).optional(),
  noteKind: z
    .enum(["interpretation", "diagnosis", "recommendation"])
    .optional(),
});
const recordSelect = {
  id: true,
  number: true,
  status: true,
  examinedAt: true,
  patient: { select: { id: true, name: true, number: true } },
};
const resultSelect = {
  id: true,
  snapshot: true,
  reviewState: true,
  performer: { select: { id: true, name: true } },
  record: { select: recordSelect },
};
function resultSummary(result: any) {
  const { snapshot, ...rest } = result;
  return {
    ...rest,
    test: {
      id: snapshot.id,
      name: snapshot.name,
      category: snapshot.categoryName,
      group: snapshot.group,
    },
  };
}
@ApiTags("Submodul daftar kerja")
@Controller("worklists")
export class WorklistsController {
  constructor(
    private db: Database,
    private records: RecordsService,
  ) {}
  @Post(":kind/search") async search(
    @Req() req: AuthRequest,
    @Param("kind") inputKind: string,
    @Body() body: unknown,
  ) {
    const kind = parse(z.enum(worklistKinds), inputKind);
    if (kind !== "referrals") requirePermission(req.actor, "medical.read");
    const { v, where: recordWhere } = this.records.search(req.actor, body);
    const extra = parse(extras, body);
    if (extra.state === "rejected" && kind !== "specimens")
      throw new BadRequestException(
        "Status ditolak hanya berlaku untuk spesimen",
      );
    if (v.from && v.to && v.from > v.to)
      throw new BadRequestException("Tanggal awal melebihi tanggal akhir");
    const visibleResults = resultScope(req.actor, v);
    const actorScope = resultScope(req.actor);
    const unrestrictedRecord = { results: { every: actorScope } };
    const rowOptions = { skip: (v.page - 1) * v.limit, take: v.limit };
    let model: any,
      where: any,
      select: any,
      orderBy: any,
      map = (x: any) => x;
    if (kind === "referrals") {
      model = this.db.examinationRecord;
      where = {
        AND: [
          recordWhere,
          { NOT: { referral: { path: ["type"], equals: "self" } } },
        ],
      };
      select = { ...recordSelect, referral: true };
      orderBy = [{ examinedAt: "desc" }, { id: "desc" }];
      map = (r: any) => ({ id: r.id, record: r, referral: r.referral });
    } else if (kind === "specimens") {
      model = this.db.specimen;
      where = {
        record: recordWhere,
        ...(v.group ||
        v.categoryId ||
        v.testId ||
        v.performerId ||
        v.reviewState
          ? { links: { some: { result: visibleResults } } }
          : {}),
        ...(extra.state === "rejected" ? { rejected: true } : {}),
        ...(extra.state === "pending"
          ? { rejected: false, receivedAt: null }
          : {}),
        ...(extra.state === "completed"
          ? { rejected: false, receivedAt: { not: null } }
          : {}),
      };
      select = {
        id: true,
        label: true,
        barcode: true,
        type: true,
        site: true,
        collectedAt: true,
        receivedAt: true,
        collector: true,
        condition: true,
        rejected: true,
        rejectionReason: true,
        record: { select: recordSelect },
        links: {
          where: { result: visibleResults },
          select: { result: { select: { id: true, snapshot: true } } },
        },
      };
      orderBy = [{ collectedAt: "desc" }, { id: "desc" }];
      map = ({ links, ...row }: any) => ({
        ...row,
        tests: links.map((l: any) => resultSummary(l.result).test),
      });
    } else if (kind === "partners") {
      model = this.db.testResult;
      where = {
        record: recordWhere,
        source: "external",
        ...visibleResults,
        ...(extra.state === "pending"
          ? { reviewState: { not: "approved" } }
          : {}),
        ...(extra.state === "completed" ? { reviewState: "approved" } : {}),
      };
      select = {
        ...resultSelect,
        source: true,
        externalReportNumber: true,
        externalReportedAt: true,
        responsible: true,
        attachments: {
          where: { purpose: "external_original" },
          select: { id: true },
        },
      };
      orderBy = [{ updatedAt: "desc" }, { id: "desc" }];
      map = ({ attachments, ...row }: any) => ({
        ...resultSummary(row),
        originalDocuments: attachments.length,
      });
    } else if (kind === "critical") {
      model = this.db.criticalResultNotification;
      where = {
        result: { record: recordWhere, ...visibleResults },
        ...(extra.state === "pending" ? { acknowledgedAt: null } : {}),
        ...(extra.state === "completed"
          ? { acknowledgedAt: { not: null } }
          : {}),
      };
      select = {
        id: true,
        parameterKey: true,
        recipient: true,
        communicationMethod: true,
        notifiedAt: true,
        acknowledgedAt: true,
        confirmation: true,
        createdAt: true,
        result: { select: resultSelect },
      };
      orderBy = [{ createdAt: "desc" }, { id: "desc" }];
      map = ({ result, ...row }: any) => ({
        ...row,
        record: result.record,
        result: resultSummary(result),
      });
    } else {
      const categoryGuard =
        v.group || v.categoryId || v.testId || v.performerId
          ? {
              OR: [
                ...(kind === "documents" ? [{ purpose: "referral" }] : []),
                {
                  result: {
                    ...visibleResults,
                    record: { organizationId: req.actor.organizationId },
                  },
                },
                { resultId: null, record: unrestrictedRecord },
              ],
            }
          : {};
      where = { AND: [{ record: recordWhere }, categoryGuard] };
      if (kind === "documents") {
        model = this.db.attachment;
        if (extra.purpose) where.AND.push({ purpose: extra.purpose });
        select = {
          id: true,
          originalName: true,
          mime: true,
          size: true,
          purpose: true,
          createdAt: true,
          record: { select: recordSelect },
          result: { select: { id: true, snapshot: true } },
        };
        orderBy = [{ createdAt: "desc" }, { id: "desc" }];
      } else {
        model = this.db.clinicalNote;
        if (extra.noteKind) where.AND.push({ kind: extra.noteKind });
        select = {
          id: true,
          kind: true,
          text: true,
          authorName: true,
          profession: true,
          source: true,
          writtenAt: true,
          record: { select: recordSelect },
          result: { select: { id: true, snapshot: true } },
        };
        orderBy = [{ writtenAt: "desc" }, { id: "desc" }];
      }
      map = ({ result, ...row }: any) => ({
        ...row,
        test: result ? resultSummary(result).test : null,
      });
    }
    const [items, total] = await this.db.$transaction([
      model.findMany({ where, select, orderBy, ...rowOptions }),
      model.count({ where }),
    ]);
    return { items: items.map(map), total, page: v.page, limit: v.limit };
  }
}
@Module({ imports: [RecordsModule], controllers: [WorklistsController] })
export class WorklistsModule {}
