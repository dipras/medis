import { createHash } from "node:crypto";

export type AiReference = {
  kind: string;
  low?: number;
  high?: number;
  text?: string;
};
export type AiParameter = {
  key: string;
  name: string;
  type: string;
  unit?: string;
  reference?: AiReference;
};
export type AiValue = {
  key: string;
  state: string;
  number?: number;
  comparator?: string;
  text?: string;
  abnormal?: boolean;
  serial?: unknown[];
  microbiology?: unknown[];
};
export type AiRecord = {
  id: string;
  revision: number;
  status: string;
  finalizedAt: Date | null;
  results: {
    id: string;
    source: string;
    snapshot: {
      name: string;
      code: string;
      categoryId: string;
      group: string;
      parameters: AiParameter[];
      allowedSpecimens: string[];
    };
    values: AiValue[];
    specimenLinks: {
      specimen: { rejected: boolean; receivedAt: Date | null };
    }[];
    notifications: { acknowledgedAt: Date | null }[];
  }[];
  attachments: { resultId: string | null; purpose: string }[];
};
export type AiCheck = {
  severity: "info" | "warning" | "critical";
  code: string;
  message: string;
  resultId?: string;
};
export type AiFact = {
  id: string;
  test: string;
  parameter: string;
  value: string;
  unit: string;
  reference: string;
  assessment: "low" | "high" | "within" | "unassessed" | "missing";
};
export type GuidelineInput = {
  id: string;
  code: string;
  title: string;
  version: number;
  reference: string;
  content: string;
  categoryIds: string[];
};
export type AiSource = Omit<GuidelineInput, "content" | "categoryIds"> & {
  excerpt: string;
  digest: string;
};
export const digest = (v: unknown) =>
  createHash("sha256").update(JSON.stringify(v)).digest("hex");
export const guidelineDigest = (doc: GuidelineInput) =>
  digest({
    id: doc.id,
    code: doc.code,
    title: doc.title,
    version: doc.version,
    reference: doc.reference,
    content: doc.content,
    categoryIds: doc.categoryIds,
  });

// This engine only compares values with the reference already selected in the
// examination snapshot. It never creates clinical thresholds or diagnoses.
export function assessRecord(record: AiRecord) {
  const facts: AiFact[] = [],
    checks: AiCheck[] = [];
  for (const result of record.results) {
    const available = result.values.some((v) => v.state === "available");
    if (
      result.source === "internal" &&
      available &&
      result.snapshot.allowedSpecimens.length &&
      !result.specimenLinks.some(
        (link) => !link.specimen.rejected && !!link.specimen.receivedAt,
      )
    )
      checks.push({
        severity: "warning",
        code: "SPECIMEN_REQUIRED",
        resultId: result.id,
        message:
          result.snapshot.name + ": belum ada spesimen diterima yang sesuai.",
      });
    if (
      result.source === "external" &&
      !record.attachments.some(
        (a) => a.resultId === result.id && a.purpose === "external_original",
      )
    )
      checks.push({
        severity: "warning",
        code: "ORIGINAL_REQUIRED",
        resultId: result.id,
        message: result.snapshot.name + ": laporan asli mitra belum tersedia.",
      });
    if (result.notifications.some((n) => !n.acknowledgedAt))
      checks.push({
        severity: "critical",
        code: "CRITICAL_UNACKNOWLEDGED",
        resultId: result.id,
        message:
          result.snapshot.name +
          ": pemberitahuan hasil kritis belum dikonfirmasi.",
      });
    for (const p of result.snapshot.parameters) {
      const v = result.values.find((value) => value.key === p.key);
      const ref = p.reference;
      const fact: AiFact = {
        id: result.id + ":" + p.key,
        test: result.snapshot.name,
        parameter: p.name,
        unit: p.unit ?? "",
        value: "Belum tersedia",
        reference:
          ref?.kind === "numeric"
            ? [
                ref.low === undefined ? "" : "≥ " + ref.low,
                ref.high === undefined ? "" : "≤ " + ref.high,
              ]
                .filter(Boolean)
                .join("; ")
            : (ref?.text ?? "Tidak ada rujukan yang berlaku"),
        assessment: "missing",
      };
      if (v?.state === "available") {
        fact.assessment = "unassessed";
        if (
          p.type === "number" &&
          typeof v.number === "number" &&
          Number.isFinite(v.number)
        ) {
          fact.value = (v.comparator ?? "=") + " " + v.number;
          if (
            (v.comparator ?? "=") === "=" &&
            ref?.kind === "numeric" &&
            (ref.low !== undefined || ref.high !== undefined)
          ) {
            fact.assessment =
              ref.low !== undefined && v.number < ref.low
                ? "low"
                : ref.high !== undefined && v.number > ref.high
                  ? "high"
                  : "within";
          }
        } else if (v.text?.trim()) fact.value = v.text;
        else if (v.serial?.length)
          fact.value = "Seri waktu tersedia; tinjau tabel hasil asli.";
        else if (v.microbiology?.length)
          fact.value = "Data mikrobiologi tersedia; tinjau tabel hasil asli.";
        else {
          fact.assessment = "missing";
          checks.push({
            severity: "warning",
            code: "VALUE_INCOMPLETE",
            resultId: result.id,
            message: p.name + ": status tersedia tanpa nilai yang sesuai.",
          });
        }
        if (fact.assessment === "unassessed")
          checks.push({
            severity: "info",
            code: "MANUAL_ASSESSMENT",
            resultId: result.id,
            message:
              p.name +
              ": memerlukan penilaian manual; tidak disimpulkan normal.",
          });
        if (v.abnormal)
          checks.push({
            severity: "warning",
            code: "STAFF_ABNORMAL_FLAG",
            resultId: result.id,
            message: p.name + ": ditandai abnormal oleh petugas.",
          });
      } else {
        fact.value =
          v?.state === "not_tested"
            ? "Tidak diperiksa"
            : v?.state === "rejected"
              ? "Sampel ditolak"
              : "Belum tersedia";
        checks.push({
          severity: "warning",
          code: "RESULT_UNAVAILABLE",
          resultId: result.id,
          message: p.name + ": " + fact.value.toLowerCase() + ".",
        });
      }
      if (["low", "high"].includes(fact.assessment))
        checks.push({
          severity: "warning",
          code: "OUTSIDE_REFERENCE",
          resultId: result.id,
          message:
            p.name +
            ": " +
            (fact.assessment === "low" ? "di bawah" : "di atas") +
            " nilai rujukan pada snapshot.",
        });
      facts.push(fact);
    }
  }
  return { facts, checks };
}
export const assessmentLabels = {
  low: "Di bawah rujukan",
  high: "Di atas rujukan",
  within: "Dalam rujukan",
  unassessed: "Perlu penilaian manual",
  missing: "Belum dapat dinilai",
};
export function structuredSummary(facts: AiFact[], checks: AiCheck[]) {
  return [
    "Ringkasan data pemeriksaan — draf untuk ditinjau.",
    ...facts.map(
      (f) =>
        f.test +
        " / " +
        f.parameter +
        ": " +
        f.value +
        (f.unit ? " " + f.unit : "") +
        ". " +
        assessmentLabels[f.assessment] +
        ".",
    ),
    ...(checks.length
      ? ["Hal yang perlu ditinjau:", ...checks.map((c) => "- " + c.message)]
      : []),
    "Ringkasan ini tidak menetapkan diagnosis atau tindakan medis.",
  ].join("\n");
}
function tokens(text: string) {
  const stop = new Set([
    "yang",
    "dan",
    "dari",
    "untuk",
    "pada",
    "dengan",
    "hasil",
    "pemeriksaan",
    "demo",
    "ai",
    "ui",
    "local",
    "lokal",
    "sop",
    "dokumen",
    "pedoman",
    "panduan",
    "test",
    "atau",
    "dalam",
  ]);
  return (
    text
      .toLocaleLowerCase("id")
      .match(/[\p{L}\p{N}]+/gu)
      ?.filter((t) => t.length > 1 && !stop.has(t) && !/^\d{5,}$/.test(t)) ?? []
  );
}
// Local BM25 retrieval. No embeddings, patient information, or queries leave the host.
export function retrieveGuidelines(
  documents: GuidelineInput[],
  query: string,
  categoryIds: string[],
): AiSource[] {
  const chunks = documents
    .filter(
      (d) =>
        !d.categoryIds.length ||
        d.categoryIds.some((id) => categoryIds.includes(id)),
    )
    .flatMap((doc) => {
      const parts: string[] = [];
      for (let i = 0; i < doc.content.length; i += 750)
        parts.push(doc.content.slice(i, i + 900));
      return parts.map((excerpt) => ({
        doc,
        excerpt,
        terms: tokens(doc.title + " " + doc.code + " " + excerpt),
      }));
    });
  if (!chunks.length) return [];
  const terms = [...new Set(tokens(query))],
    average =
      chunks.reduce((n, c) => n + c.terms.length, 0) / chunks.length || 1;
  const frequencies = new Map<string, number>();
  for (const chunk of chunks)
    for (const term of new Set(chunk.terms))
      frequencies.set(term, (frequencies.get(term) ?? 0) + 1);
  return chunks
    .map((chunk) => {
      let score = 0;
      for (const term of terms) {
        const frequency = chunk.terms.filter((t) => t === term).length;
        if (!frequency) continue;
        const matching = frequencies.get(term) ?? 0;
        const idf = Math.log(
          1 + (chunks.length - matching + 0.5) / (matching + 0.5),
        );
        score +=
          (idf * frequency * 2.2) /
          (frequency + 1.2 * (0.25 + (0.75 * chunk.terms.length) / average));
      }
      return { ...chunk, score };
    })
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score || a.doc.id.localeCompare(b.doc.id))
    .filter((c, i, all) => all.findIndex((x) => x.doc.id === c.doc.id) === i)
    .slice(0, 4)
    .map(({ doc, excerpt }) => ({
      id: doc.id,
      code: doc.code,
      title: doc.title,
      version: doc.version,
      reference: doc.reference,
      excerpt,
      digest: guidelineDigest(doc),
    }));
}
