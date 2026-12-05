import { useState } from "react";
import { ArrowRight, Download, Printer, RefreshCw, Search } from "lucide-react";
import { SpecimenLabelDialog, SpecimenLookup } from "./SpecimenTools";
import { download } from "./api";
import { DateRangeFilter } from "./DateRangeFilter";
import {
  Badge,
  Empty,
  ErrorState,
  Field,
  fmt,
  Loading,
  Pager,
  useApp,
  useData,
} from "./ui";
const descriptions: Record<string, string> = {
  referrals:
    "Fasilitas dan poli pengirim, surat, serta alasan rujukan. Buka catatan untuk melengkapi rujukan.",
  specimens:
    "Pantau pengambilan, penerimaan dan penolakan spesimen. Buka pemeriksaan untuk mencatat spesimen sesuai tes.",
  partners:
    "Hasil eksternal, fasilitas pelaksana dan kelengkapan laporan asli. Verifikasi internal mencatat hasil dari mitra.",
  critical:
    "Pemberitahuan yang berasal dari aturan kritis fasilitas. Buka hasil terkait untuk mencatat penerima dan konfirmasi.",
  documents:
    "Lampiran privat dalam lingkup Anda. Unduhan selalu diperiksa kembali oleh server.",
  notes:
    "Interpretasi, diagnosis dan rekomendasi tindakan dokter beserta penulis, profesi dan sumbernya. Buka pemeriksaan untuk menambahkan catatan.",
};
export function WorklistPage({
  kind,
  title,
  preset = {},
}: {
  kind: string;
  title: string;
  preset?: Record<string, string>;
}) {
  const { go, act, busy } = useApp();
  const [label, setLabel] = useState<{
    recordId: string;
    specimenId: string;
  } | null>(null);
  const [filters, setFilters] = useState<any>({
    q: "",
    state: kind === "critical" ? "pending" : "all",
    from: "",
    to: "",
    page: 1,
    limit: 10,
  });
  const catalog = useData("/catalog");
  const body = {
    ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== "")),
    ...preset,
  };
  const list = useData("/worklists/" + kind + "/search", body, true);
  const change = (key: string, value: string) =>
    setFilters({ ...filters, [key]: value, page: 1 });
  const section =
    kind === "referrals"
      ? "referral"
      : kind === "specimens"
        ? "specimens"
        : kind === "notes"
          ? "notes"
          : ["documents", "partners"].includes(kind)
            ? "documents"
            : "results";
  return (
    <section className="surface">
      <div className="section-heading">
        <div>
          <h2>{title}</h2>
          <p>{descriptions[kind]}</p>
        </div>
        <button onClick={list.reload}>
          <RefreshCw size={15} />
          Perbarui
        </button>
      </div>
      <DateRangeFilter
        value={{ from: filters.from, to: filters.to }}
        onChange={(range) => setFilters({ ...filters, ...range, page: 1 })}
      />
      <div className="toolbar">
        <label className="search-box">
          <Search size={18} />
          <input
            aria-label="Cari daftar kerja"
            maxLength={200}
            placeholder="Nomor pemeriksaan, RM, atau nama pasien…"
            value={filters.q}
            onChange={(e) => change("q", e.target.value)}
          />
        </label>
        {["specimens", "partners", "critical"].includes(kind) && (
          <select
            aria-label="Status submodul"
            disabled={!!preset.state}
            value={preset.state ?? filters.state}
            onChange={(e) => change("state", e.target.value)}
          >
            <option value="all">Semua</option>
            <option value="pending">
              {kind === "specimens"
                ? "Belum diterima"
                : kind === "critical"
                  ? "Belum dikonfirmasi"
                  : "Belum disetujui"}
            </option>
            <option value="completed">
              {kind === "specimens"
                ? "Diterima"
                : kind === "critical"
                  ? "Sudah dikonfirmasi"
                  : "Disetujui"}
            </option>
            {kind === "specimens" && <option value="rejected">Ditolak</option>}
          </select>
        )}
        {kind === "documents" && !preset.purpose && (
          <select
            aria-label="Jenis dokumen"
            value={filters.purpose ?? ""}
            onChange={(e) => change("purpose", e.target.value)}
          >
            <option value="">Semua dokumen</option>
            <option value="referral">Surat rujukan</option>
            <option value="external_original">Laporan asli mitra</option>
            <option value="support">Pendukung</option>
          </select>
        )}
        {kind === "notes" && (
          <select
            aria-label="Jenis catatan"
            value={filters.noteKind ?? ""}
            onChange={(e) => change("noteKind", e.target.value)}
          >
            <option value="">Semua catatan dokter</option>
            <option value="interpretation">Interpretasi</option>
            <option value="diagnosis">Diagnosis dokter</option>
            <option value="recommendation">Rekomendasi tindakan</option>
          </select>
        )}
      </div>
      {kind === "specimens" && <SpecimenLookup />}
      {kind !== "referrals" && (
        <details className="filter-details">
          <summary>Filter fasilitas</summary>
          <div className="form-grid">
            <Field label="Fasilitas pelaksana daftar kerja">
              <select
                value={filters.performerId ?? ""}
                onChange={(e) => change("performerId", e.target.value)}
              >
                <option value="">Semua fasilitas</option>
                {catalog.data?.organizations.map((o: any) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        </details>
      )}
      <p className="muted worklist-count">
        {list.data?.total ?? 0} entri dalam lingkup akses Anda
      </p>
      {list.loading ? (
        <Loading />
      ) : list.error ? (
        <ErrorState message={list.error} retry={list.reload} />
      ) : !list.data?.items.length ? (
        <Empty>
          Belum ada entri pada filter ini. Pencatatan dilakukan dari detail
          pemeriksaan.
        </Empty>
      ) : (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>PASIEN / PEMERIKSAAN</th>
                <th>RINCIAN</th>
                <th>WAKTU / STATUS</th>
                <th>AKSI</th>
              </tr>
            </thead>
            <tbody>
              {list.data.items.map((row: any) => (
                <tr key={row.id}>
                  <td>
                    <strong>{row.record.patient.name}</strong>
                    <small>{row.record.patient.number}</small>
                    <span className="mono">{row.record.number}</span>
                    <small>
                      <Badge status={row.record.status} />
                    </small>
                  </td>
                  <td>
                    <WorklistDescription
                      kind={kind}
                      row={row}
                      catalog={catalog.data}
                    />
                  </td>
                  <td>
                    <WorklistState kind={kind} row={row} />
                  </td>
                  <td>
                    <div className="worklist-actions">
                      <button
                        className="text-button"
                        onClick={() =>
                          go("detail", row.record.id, false, { section })
                        }
                      >
                        Buka pemeriksaan <ArrowRight size={14} />
                      </button>
                      {kind === "documents" && (
                        <button
                          disabled={busy}
                          onClick={() =>
                            act(() =>
                              download(
                                "/records/" +
                                  row.record.id +
                                  "/attachments/" +
                                  row.id,
                                row.originalName,
                              ),
                            ).catch(() => {})
                          }
                        >
                          <Download size={14} />
                          Unduh dokumen
                        </button>
                      )}
                      {kind === "specimens" && (
                        <button
                          disabled={busy}
                          onClick={() =>
                            setLabel({
                              recordId: row.record.id,
                              specimenId: row.id,
                            })
                          }
                        >
                          <Printer size={14} />
                          Cetak label
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {list.data && (
        <Pager
          page={filters.page}
          limit={10}
          total={list.data.total}
          onChange={(page) => setFilters({ ...filters, page })}
        />
      )}
      {label && <SpecimenLabelDialog {...label} close={() => setLabel(null)} />}
    </section>
  );
}
function WorklistDescription({ kind, row: r, catalog }: any) {
  if (kind === "referrals")
    return (
      <>
        <strong>
          {catalog?.organizations.find(
            (o: any) => o.id === r.referral.senderOrganizationId,
          )?.name ??
            (r.referral.type === "external"
              ? "Rujukan eksternal"
              : "Rujukan internal")}
        </strong>
        <small>{r.referral.unit ?? "Poli tidak dicatat"}</small>
        <small>{r.referral.letterNumber ?? "Nomor surat belum dicatat"}</small>
      </>
    );
  if (kind === "specimens")
    return (
      <>
        <strong>
          {r.label} · {r.type}
        </strong>
        <small className="mono">{r.barcode}</small>
        <small>
          {r.site ?? ""} · {r.collector}
        </small>
        <small>{r.tests.map((t: any) => t.name).join(", ")}</small>
        {r.rejected && <small>{r.rejectionReason}</small>}
      </>
    );
  if (kind === "partners")
    return (
      <>
        <strong>{r.test.name}</strong>
        <small>
          {r.performer.name} · {r.externalReportNumber}
        </small>
        <small>
          {r.responsible} · {r.originalDocuments} dokumen asli
        </small>
      </>
    );
  if (kind === "critical")
    return (
      <>
        <strong>
          {r.result.test.name} · {r.parameterKey}
        </strong>
        <small>
          {r.recipient ?? "Penerima belum dicatat"} ·{" "}
          {r.communicationMethod ?? "Metode belum dicatat"}
        </small>
        {r.confirmation && <small>{r.confirmation}</small>}
      </>
    );
  if (kind === "documents")
    return (
      <>
        <strong>{r.originalName}</strong>
        <small>
          {r.test?.name ?? "Dokumen pemeriksaan"} ·{" "}
          {r.purpose === "referral"
            ? "Surat rujukan"
            : r.purpose === "external_original"
              ? "Laporan asli mitra"
              : "Pendukung"}
        </small>
        <small>
          {r.mime} · {(r.size / 1024).toFixed(1)} KB
        </small>
      </>
    );
  return (
    <>
      <strong>
        {r.kind === "diagnosis"
          ? "Diagnosis dokter"
          : r.kind === "recommendation"
            ? "Rekomendasi tindakan"
            : "Interpretasi"}
      </strong>
      <p className="worklist-note">{r.text}</p>
      <small>
        {r.authorName} · {r.profession} · {r.source}
      </small>
    </>
  );
}
function WorklistState({ kind, row: r }: any) {
  if (kind === "specimens")
    return (
      <>
        <span className={"badge " + (r.rejected ? "cancelled" : "neutral")}>
          {r.rejected
            ? "Ditolak"
            : r.receivedAt
              ? "Diterima"
              : "Belum diterima"}
        </span>
        <small>Diambil: {fmt(r.collectedAt)}</small>
        {r.receivedAt && <small>Diterima: {fmt(r.receivedAt)}</small>}
      </>
    );
  if (kind === "partners")
    return (
      <>
        <span className="badge neutral">
          {r.reviewState === "approved" ? "Disetujui" : "Belum disetujui"}
        </span>
        {r.externalReportedAt && <small>{fmt(r.externalReportedAt)}</small>}
      </>
    );
  if (kind === "critical")
    return (
      <>
        <span
          className={
            "badge " + (r.acknowledgedAt ? "neutral" : "pending_review")
          }
        >
          {r.acknowledgedAt ? "Dikonfirmasi" : "Belum dikonfirmasi"}
        </span>
        <small>{fmt(r.acknowledgedAt ?? r.createdAt)}</small>
      </>
    );
  return <>{fmt(r.createdAt ?? r.writtenAt ?? r.record.examinedAt)}</>;
}
