import {
  Body,
  Controller,
  Get,
  Delete,
  Injectable,
  Module,
  Param,
  Patch,
  Post,
  Req,
  ConflictException,
  BadRequestException,
  NotFoundException,
} from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { z } from "zod";
import { Database } from "../common/database";
import { AuthRequest, Require } from "../common/security";
import {
  lockCatalog,
  masterKeys,
  type MasterKind,
} from "../common/catalog-keys";
import {
  id,
  parametersSchema,
  parse,
  testSchema,
  text,
} from "../common/validation";
export const specimenTypes = [
  "darah_utuh",
  "serum",
  "plasma",
  "urine",
  "feses",
  "sputum",
  "saliva",
  "swab",
  "pus",
  "jaringan",
  "sel",
  "semen",
  "cairan_serebrospinal",
  "pleura",
  "asites",
  "sendi",
];
@Injectable()
export class CatalogService {
  constructor(private db: Database) {}
  async all() {
    const [categories, tests, panels, templates, organizations, practitioners] =
      await Promise.all([
        this.db.category.findMany({
          where: { deletedAt: null },
          orderBy: { name: "asc" },
        }),
        this.db.testDefinition.findMany({
          where: { deletedAt: null, category: { deletedAt: null } },
          include: { category: true },
          orderBy: { name: "asc" },
        }),
        this.db.panelDefinition.findMany({
          where: { deletedAt: null },
          include: { tests: true },
        }),
        this.db.resultTemplate.findMany({ where: { deletedAt: null } }),
        this.db.organization.findMany(),
        this.db.practitioner.findMany(),
      ]);
    return {
      categories,
      tests,
      panels,
      templates,
      organizations,
      practitioners,
      specimenTypes,
    };
  }
  async test(input: unknown, testId?: string) {
    const { version: expectedVersion, ...v } = parse(testSchema, input);
    if (v.allowedSpecimens.some((t) => !specimenTypes.includes(t)))
      throw new BadRequestException("Jenis spesimen tidak dikenal");
    return this.db.$transaction(async (tx) => {
      await lockCatalog(tx);
      const category = await tx.category.findFirstOrThrow({
        where: { id: v.categoryId, deletedAt: null },
      });
      if (category.group !== "laboratory" && v.allowedSpecimens.length)
        throw new BadRequestException("Kategori ini tidak memakai spesimen");
      if (v.templateId)
        await tx.resultTemplate.findFirstOrThrow({
          where: { id: v.templateId, deletedAt: null, active: true },
        });
      const old = testId
        ? await tx.testDefinition.findFirstOrThrow({
            where: { id: parse(id, testId), deletedAt: null },
          })
        : null;
      const version = old ? old.version + 1 : 1;
      const keys = await masterKeys(tx, "tests", v.name, v.code, old?.id);
      if (
        old &&
        expectedVersion !== undefined &&
        old.version !== expectedVersion
      )
        throw new ConflictException("Master berubah, muat ulang");
      if (old) {
        const claimed = await tx.testDefinition.updateMany({
          where: { id: old.id, version: old.version, deletedAt: null },
          data: {
            ...v,
            ...keys,
            version,
            templateId: v.templateId ?? null,
            method: v.method ?? null,
            instrument: v.instrument ?? null,
            externalCode: v.externalCode ?? null,
          },
        });
        if (!claimed.count)
          throw new ConflictException("Master berubah, muat ulang");
      }
      const test = old
        ? await tx.testDefinition.findUniqueOrThrow({ where: { id: old.id } })
        : await tx.testDefinition.create({ data: { ...v, ...keys } });
      await tx.catalogVersion.create({
        data: {
          testId: test.id,
          version,
          snapshot: JSON.parse(JSON.stringify(test)),
        },
      });
      return test;
    });
  }
  async remove(kind: MasterKind, masterId: string, input: unknown) {
    const v = parse(
      z.strictObject({ version: z.number().int().min(1).optional() }),
      input,
    );
    const p = parse(id, masterId);
    return this.db.$transaction(async (tx) => {
      await lockCatalog(tx);
      const models = {
        categories: tx.category,
        tests: tx.testDefinition,
        templates: tx.resultTemplate,
        panels: tx.panelDefinition,
      };
      const model: any = models[kind];
      const item = await model.findFirst({ where: { id: p, deletedAt: null } });
      if (!item)
        throw new NotFoundException(
          "Master sudah dihapus atau tidak ditemukan",
        );
      if (v.version !== undefined && item.version !== v.version)
        throw new ConflictException(
          "Master berubah, muat ulang sebelum menghapus",
        );
      const deletedAt = new Date();
      const archive = (itemId: string) => ({
        active: false,
        deletedAt,
        nameKey: null,
        codeKey: null,
        code: "@deleted:" + itemId,
      });
      const victims =
        kind === "categories"
          ? await tx.testDefinition.findMany({
              where: { categoryId: p, deletedAt: null },
            })
          : kind === "tests"
            ? [item]
            : [];
      for (const old of victims) {
        const claim = await tx.testDefinition.updateMany({
          where: { id: old.id, version: old.version, deletedAt: null },
          data: { ...archive(old.id), version: { increment: 1 } },
        });
        if (!claim.count)
          throw new ConflictException("Tes berubah, muat ulang");
        await tx.catalogVersion.upsert({
          where: { testId_version: { testId: old.id, version: old.version } },
          create: {
            testId: old.id,
            version: old.version,
            snapshot: JSON.parse(JSON.stringify(old)),
          },
          update: {},
        });
        const changed = await tx.testDefinition.findUniqueOrThrow({
          where: { id: old.id },
        });
        await tx.catalogVersion.create({
          data: {
            testId: old.id,
            version: changed.version,
            snapshot: JSON.parse(JSON.stringify(changed)),
          },
        });
      }
      const affectedPanels = await tx.panelDefinition.findMany({
        where:
          kind === "panels"
            ? { id: p, deletedAt: null }
            : {
                deletedAt: null,
                tests: {
                  some: { testId: { in: victims.map((t: any) => t.id) } },
                },
              },
        include: { tests: true },
      });
      for (const old of affectedPanels) {
        const claim = await tx.panelDefinition.updateMany({
          where: { id: old.id, version: old.version, deletedAt: null },
          data: {
            ...(kind === "panels" ? archive(old.id) : { active: false }),
            version: { increment: 1 },
          },
        });
        if (!claim.count)
          throw new ConflictException("Panel berubah, muat ulang");
        await tx.panelVersion.upsert({
          where: { panelId_version: { panelId: old.id, version: old.version } },
          create: {
            panelId: old.id,
            version: old.version,
            snapshot: JSON.parse(JSON.stringify(old)),
          },
          update: {},
        });
        const changed = await tx.panelDefinition.findUniqueOrThrow({
          where: { id: old.id },
          include: { tests: true },
        });
        await tx.panelVersion.create({
          data: {
            panelId: old.id,
            version: changed.version,
            snapshot: JSON.parse(JSON.stringify(changed)),
          },
        });
      }
      if (kind === "categories" || kind === "templates") {
        const claim = await model.updateMany({
          where: {
            id: p,
            deletedAt: null,
            ...(kind === "templates" ? { version: item.version } : {}),
          },
          data: {
            ...archive(p),
            ...(kind === "templates" ? { version: { increment: 1 } } : {}),
          },
        });
        if (!claim.count)
          throw new ConflictException("Master berubah, muat ulang");
      }
      return {
        message:
          "Master dihapus dari pilihan pemeriksaan. Riwayat hasil tetap tersimpan.",
        removedTests: victims.length,
      };
    });
  }
}
@ApiTags("Katalog dan fasilitas")
@Controller("catalog")
export class CatalogController {
  constructor(
    private db: Database,
    private service: CatalogService,
  ) {}
  @Get() all() {
    return this.service.all();
  }
  @Require("catalog.examinations.write") @Post("categories") category(
    @Body() b: unknown,
  ) {
    const v = parse(
      z.strictObject({
        code: text,
        name: text,
        group: z.enum(["laboratory", "radiology", "other"]),
      }),
      b,
    );
    return this.db.$transaction(async (tx) => {
      await lockCatalog(tx);
      return tx.category.create({
        data: { ...v, ...(await masterKeys(tx, "categories", v.name, v.code)) },
      });
    });
  }
  @Require("catalog.examinations.write")
  @Patch("categories/:id")
  updateCategory(@Param("id") p: string, @Body() b: unknown) {
    const v = parse(z.strictObject({ name: text, active: z.boolean() }), b);
    return this.db.$transaction(async (tx) => {
      await lockCatalog(tx);
      const old = await tx.category.findFirstOrThrow({
        where: { id: parse(id, p), deletedAt: null },
      });
      return tx.category.update({
        where: { id: old.id, deletedAt: null },
        data: {
          ...v,
          ...(await masterKeys(tx, "categories", v.name, old.code, old.id)),
        },
      });
    });
  }
  @Require("catalog.examinations.write") @Patch("panels/:id") updatePanel(
    @Param("id") p: string,
    @Body() b: unknown,
  ) {
    const v = parse(
      z.strictObject({
        name: text,
        active: z.boolean(),
        testIds: z.array(id).min(1).max(100),
        version: z.number().int().min(1),
      }),
      b,
    );
    return this.db.$transaction(async (tx) => {
      await lockCatalog(tx);
      const old = await tx.panelDefinition.findUniqueOrThrow({
        where: { id: parse(id, p), deletedAt: null },
        include: { tests: true },
      });
      const ids = [...new Set(v.testIds)];
      const count = await tx.testDefinition.count({
        where: {
          id: { in: ids },
          active: true,
          deletedAt: null,
          category: { active: true, deletedAt: null },
        },
      });
      if (count !== ids.length)
        throw new BadRequestException("Anggota panel harus tes aktif");
      const claim = await tx.panelDefinition.updateMany({
        where: { id: p, version: v.version, deletedAt: null },
        data: {
          ...(await masterKeys(tx, "panels", v.name, old.code, old.id)),
          active: v.active,
          version: { increment: 1 },
        },
      });
      if (!claim.count)
        throw new ConflictException("Panel berubah, muat ulang");
      await tx.panelVersion.upsert({
        where: { panelId_version: { panelId: p, version: old.version } },
        create: {
          panelId: p,
          version: old.version,
          snapshot: JSON.parse(JSON.stringify(old)),
        },
        update: {},
      });
      await tx.panelTest.deleteMany({ where: { panelId: p } });
      await tx.panelTest.createMany({
        data: ids.map((testId) => ({ panelId: p, testId })),
      });
      const panel = await tx.panelDefinition.findUniqueOrThrow({
        where: { id: p },
        include: { tests: true },
      });
      await tx.panelVersion.create({
        data: {
          panelId: p,
          version: panel.version,
          snapshot: JSON.parse(JSON.stringify(panel)),
        },
      });
      return panel;
    });
  }

  @Require("catalog.examinations.write") @Post("tests") test(
    @Body() b: unknown,
  ) {
    return this.service.test(b);
  }
  @Require("catalog.examinations.write") @Patch("tests/:id") updateTest(
    @Body() b: unknown,
    @Param("id") p: string,
  ) {
    return this.service.test(b, p);
  }
  @Require("catalog.examinations.write") @Post("templates") template(
    @Body() b: unknown,
  ) {
    const v = parse(
      z.strictObject({ code: text, name: text, fields: parametersSchema }),
      b,
    );
    return this.db.$transaction(async (tx) => {
      await lockCatalog(tx);
      return tx.resultTemplate.create({
        data: { ...v, ...(await masterKeys(tx, "templates", v.name, v.code)) },
      });
    });
  }
  @Require("catalog.examinations.write")
  @Patch("templates/:id")
  async updateTemplate(@Body() b: unknown, @Param("id") p: string) {
    const v = parse(
      z.strictObject({
        name: text,
        fields: parametersSchema,
        version: z.number().int().min(1),
        active: z.boolean(),
      }),
      b,
    );
    return this.db.$transaction(async (tx) => {
      await lockCatalog(tx);
      const old = await tx.resultTemplate.findFirstOrThrow({
        where: { id: parse(id, p), deletedAt: null },
      });
      const changed = await tx.resultTemplate.updateMany({
        where: { id: p, version: v.version, deletedAt: null },
        data: {
          ...v,
          ...(await masterKeys(tx, "templates", v.name, old.code, old.id)),
          version: { increment: 1 },
        },
      });
      if (!changed.count) throw new ConflictException("Templat telah berubah");
      return tx.resultTemplate.findUniqueOrThrow({ where: { id: p } });
    });
  }
  @Require("catalog.examinations.write") @Post("panels") async panel(
    @Body() b: unknown,
  ) {
    const v = parse(
      z.strictObject({
        code: text,
        name: text,
        testIds: z.array(id).min(1).max(100),
      }),
      b,
    );
    const { testIds, ...data } = v;
    return this.db.$transaction(async (tx) => {
      await lockCatalog(tx);
      const ids = [...new Set(testIds)];
      if (
        (await tx.testDefinition.count({
          where: {
            id: { in: ids },
            active: true,
            deletedAt: null,
            category: { active: true, deletedAt: null },
          },
        })) !== ids.length
      )
        throw new BadRequestException("Anggota panel harus tes aktif");
      return tx.panelDefinition.create({
        data: {
          ...data,
          ...(await masterKeys(tx, "panels", data.name, data.code)),
          tests: { create: ids.map((testId) => ({ testId })) },
        },
      });
    });
  }
  @Require("catalog.examinations.write")
  @Delete("categories/:id")
  removeCategory(@Param("id") p: string, @Body() b: unknown) {
    return this.service.remove("categories", p, b);
  }
  @Require("catalog.examinations.write") @Delete("tests/:id") removeTest(
    @Param("id") p: string,
    @Body() b: unknown,
  ) {
    return this.service.remove("tests", p, b);
  }
  @Require("catalog.examinations.write")
  @Delete("templates/:id")
  removeTemplate(@Param("id") p: string, @Body() b: unknown) {
    return this.service.remove("templates", p, b);
  }
  @Require("catalog.examinations.write") @Delete("panels/:id") removePanel(
    @Param("id") p: string,
    @Body() b: unknown,
  ) {
    return this.service.remove("panels", p, b);
  }
  @Require("catalog.write") @Post("organizations") organization(
    @Body() b: unknown,
  ) {
    return this.db.organization.create({
      data: parse(
        z.strictObject({
          name: text,
          kind: z.enum(["recorder", "partner", "referrer"]),
        }),
        b,
      ),
    });
  }
  @Require("catalog.write") @Post("practitioners") practitioner(
    @Body() b: unknown,
  ) {
    return this.db.practitioner.create({
      data: parse(
        z.strictObject({ name: text, profession: text, organizationId: id }),
        b,
      ),
    });
  }
  @Require("catalog.write") @Patch("organizations/:id") updateOrganization(
    @Param("id") p: string,
    @Body() b: unknown,
  ) {
    return this.db.organization.update({
      where: { id: parse(id, p) },
      data: parse(
        z.strictObject({
          name: text,
          kind: z.enum(["recorder", "partner", "referrer"]),
        }),
        b,
      ),
    });
  }
  @Require("catalog.write") @Patch("practitioners/:id") updatePractitioner(
    @Param("id") p: string,
    @Body() b: unknown,
  ) {
    return this.db.practitioner.update({
      where: { id: parse(id, p) },
      data: parse(
        z.strictObject({ name: text, profession: text, organizationId: id }),
        b,
      ),
    });
  }
  @Require("critical.approve")
  @Post("critical-rules/:id/disable")
  async disable(@Req() r: AuthRequest, @Param("id") p: string) {
    const rule = await this.db.criticalRule.findFirstOrThrow({
      where: { id: parse(id, p), organizationId: r.actor.organizationId },
    });
    return this.db.criticalRule.update({
      where: { id: rule.id },
      data: { active: false },
    });
  }
  @Require("medical.read") @Get("critical-rules") rules(@Req() r: AuthRequest) {
    return this.db.criticalRule.findMany({
      where: { organizationId: r.actor.organizationId },
    });
  }
  @Require("critical.approve") @Post("critical-rules") async rule(
    @Req() r: AuthRequest,
    @Body() b: unknown,
  ) {
    const v = parse(
      z.strictObject({
        testId: id,
        parameterKey: text,
        low: z.number().optional(),
        high: z.number().optional(),
        unit: z.string().max(50),
        method: z.string().max(200),
        context: text,
      }),
      b,
    );
    if (v.low === undefined && v.high === undefined)
      throw new BadRequestException("Ambang wajib");
    if (v.low !== undefined && v.high !== undefined && v.low >= v.high)
      throw new BadRequestException("Ambang tidak valid");
    const t = await this.db.testDefinition.findUniqueOrThrow({
      where: { id: v.testId },
    });
    if (
      !(t.parameters as any[]).some(
        (p) =>
          p.key === v.parameterKey &&
          p.type === "number" &&
          p.unit === v.unit &&
          p.method === v.method,
      )
    )
      throw new BadRequestException(
        "Parameter, metode, atau satuan tidak sesuai",
      );
    return this.db.criticalRule.create({
      data: { ...v, organizationId: r.actor.organizationId },
    });
  }
  @Require("critical.approve")
  @Post("critical-rules/:id/approve")
  async approve(@Req() r: AuthRequest, @Param("id") p: string) {
    const rule = await this.db.criticalRule.findFirstOrThrow({
      where: { id: parse(id, p), organizationId: r.actor.organizationId },
    });
    return this.db.criticalRule.update({
      where: { id: rule.id },
      data: { active: true, approvedAt: new Date(), approvedBy: r.actor.id },
    });
  }
}
@Module({
  controllers: [CatalogController],
  providers: [CatalogService],
  exports: [CatalogService],
})
export class CatalogModule {}
