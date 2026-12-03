export type Submodule = {
  key: string;
  label: string;
  kind?: string;
  permission?: string;
  filters?: Record<string, string>;
};
export const sections: Record<string, Submodule[]> = {
  summary: [{ key: "overview", label: "Ringkasan ruang kerja" }],
  patients: [
    { key: "registry", label: "Daftar pasien" },
    { key: "history", label: "Riwayat pasien" },
    { key: "duplicates", label: "Kemungkinan pasien ganda" },
  ],
  records: [
    { key: "all", label: "Semua pemeriksaan" },
    {
      key: "assignments",
      label: "Penugasan petugas",
      permission: "record.assign",
    },
    { key: "referrals", label: "Rujukan", kind: "referrals" },
    {
      key: "specimens",
      label: "Pengambilan dan penerimaan spesimen",
      kind: "specimens",
      permission: "medical.read",
    },
    {
      key: "partners",
      label: "Hasil fasilitas mitra",
      kind: "partners",
      permission: "medical.read",
    },
    {
      key: "notes",
      label: "Interpretasi dan diagnosis",
      kind: "notes",
      permission: "medical.read",
    },
  ],
  laboratory: [{ key: "all", label: "Semua hasil laboratorium" }],
  radiology: [{ key: "all", label: "Semua hasil radiologi" }],
  other: [{ key: "all", label: "Semua hasil penunjang" }],
  verify: [
    {
      key: "pending",
      label: "Hasil menunggu verifikasi",
      filters: { status: "pending_review" },
    },
    { key: "critical", label: "Pemberitahuan hasil kritis", kind: "critical" },
    { key: "notes", label: "Interpretasi dan diagnosis", kind: "notes" },
  ],
  reports: [
    { key: "all", label: "Semua laporan" },
    { key: "draft", label: "Laporan draf", filters: { status: "draft" } },
    { key: "final", label: "Laporan final", filters: { status: "final" } },
    { key: "amended", label: "Laporan revisi", filters: { status: "amended" } },
    { key: "documents", label: "Lampiran privat", kind: "documents" },
    {
      key: "originals",
      label: "Laporan asli mitra",
      kind: "documents",
      filters: { purpose: "external_original" },
    },
    {
      key: "letters",
      label: "Surat rujukan",
      kind: "documents",
      filters: { purpose: "referral" },
    },
  ],
  master: [
    { key: "tests", label: "Tes pemeriksaan" },
    { key: "categories", label: "Kategori" },
    { key: "panels", label: "Panel" },
    { key: "templates", label: "Templat hasil" },
    {
      key: "ai-guidelines",
      label: "Pedoman AI lokal",
      permission: "catalog.examinations.write",
    },
    { key: "organizations", label: "Fasilitas" },
    { key: "practitioners", label: "Praktisi" },
    {
      key: "critical",
      label: "Aturan hasil kritis",
      permission: "critical.approve",
    },
  ],
  settings: [
    { key: "overview", label: "Ikhtisar pengaturan" },
    { key: "users", label: "Pengguna", permission: "users.manage" },
    {
      key: "assignments",
      label: "Penugasan petugas input",
      permission: "record.assign",
    },
    { key: "roles", label: "Kewenangan akun" },
    { key: "audit", label: "Jejak audit", permission: "audit.read" },
    {
      key: "operations",
      label: "Backup dan layanan lokal",
      permission: "users.manage",
    },
    { key: "account", label: "Akun dan sesi saya" },
  ],
};
export function submodules(
  page: string,
  catalog?: any,
  _user?: any,
): Submodule[] {
  return [
    ...(sections[page] ?? []),
    ...(["laboratory", "radiology", "other"].includes(page)
      ? (catalog?.categories ?? [])
          .filter((c: any) => c.group === page)
          .map((c: any) => ({
            key: "category-" + c.id,
            label: c.name.replace(/\s*-\s*DEMO$/i, ""),
            kind: "category",
            filters: {
              categoryId: c.id,
            },
          }))
      : []),
  ];
}
export function workspaceHash(route: {
  page: string;
  id?: string;
  submodule?: string;
}) {
  if (route.page === "detail" && route.id) return "#/detail/" + route.id;
  return "#/" + route.page + (route.submodule ? "/" + route.submodule : "");
}
export function initialWorkspace(): Record<string, any> {
  const [page, section] = window.location.hash.replace(/^#\/?/, "").split("/");
  if (page === "detail" && section && /^[0-9a-f-]{36}$/i.test(section))
    return { page: "detail", id: section };
  if (!sections[page]) return { page: "summary" };
  return {
    page,
    submodule:
      section && /^[a-z0-9-]{1,70}$/i.test(section) ? section : undefined,
  };
}
