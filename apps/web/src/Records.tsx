import { useState } from "react";
import { ArrowRight, Plus, Search } from "lucide-react";
import { send } from "./api";
import { roleLabels } from "./roles";
import { DateRangeFilter } from "./DateRangeFilter";
import {
  examinationModules,
  matchesExaminationModule,
  type ExaminationModule,
  type ExaminationSelection,
} from "./examinations";
import {
  Badge,
  Empty,
  ErrorState,
  Field,
  fmt,
  Loading,
  Modal,
  Pager,
  statusText,
  useApp,
  useData,
  useUnsaved,
} from "./ui";
export function RecordsPage({
  page: kind,
  title,
  preset = {},
}: {
  page: string;
  title?: string;
  preset?: Record<string, string>;
}) {
  const { go } = useApp();
  const [filters, setFilters] = useState<any>({
    q: "",
    page: 1,
    limit: 10,
    status: preset.status ?? (kind === "verify" ? "pending_review" : ""),
    from: "",
    to: "",
    categoryId: preset.categoryId ?? "",
    testId: "",
    referralType: "",
    performerId: "",
    group: preset.group ?? "",
  });
  const body = {
    ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== "")),
    ...Object.fromEntries(
      Object.entries(preset).filter(([key]) => key !== "group"),
    ),
    ...(["laboratory", "radiology", "other"].includes(kind)
      ? { group: kind }
      : {}),
  };
  const list = useData("/records/search", body, true);
  const catalog = useData("/catalog");
  return (
    <section className="surface">
      <div className="section-heading">
        <div>
          <h2>
            {title ??
              (kind === "verify"
                ? "Daftar tinjauan"
                : kind === "reports"
                  ? "Dokumen pemeriksaan"
                  : "Daftar pemeriksaan")}
          </h2>
          <p>
            {kind === "verify"
              ? "Hasil menunggu pemeriksaan dan pengesahan."
              : "Cari catatan berdasarkan nomor pemeriksaan atau identitas pasien."}
          </p>
        </div>
        <span className="badge neutral">{list.data?.total ?? 0} catatan</span>
      </div>
      <DateRangeFilter
        value={{ from: filters.from, to: filters.to }}
        onChange={(range) => setFilters({ ...filters, ...range, page: 1 })}
      />
      <details className="filter-details">
        <summary>Filter tes dan rujukan</summary>
        <div className="form-grid">
          {!preset.categoryId && (
            <Field label="Kategori daftar pemeriksaan">
              <select
                value={filters.categoryId}
                onChange={(e) =>
                  setFilters({
                    ...filters,
                    categoryId: e.target.value,
                    testId: "",
                    page: 1,
                  })
                }
              >
                <option value="">Semua kategori</option>
                {catalog.data?.categories
                  .filter(
                    (c: any) =>
                      ((!filters.group || c.group === filters.group) &&
                        !["laboratory", "radiology", "other"].includes(kind)) ||
                      c.group === kind,
                  )
                  .map((c: any) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </Field>
          )}
          <Field label="Tes daftar pemeriksaan">
            <select
              value={filters.testId}
              onChange={(e) =>
                setFilters({ ...filters, testId: e.target.value, page: 1 })
              }
            >
              <option value="">Semua tes</option>
              {catalog.data?.tests
                .filter(
                  (t: any) =>
                    (!filters.categoryId ||
                      t.categoryId === filters.categoryId) &&
                    (!filters.group || t.category.group === filters.group) &&
                    (!["laboratory", "radiology", "other"].includes(kind) ||
                      t.category.group === kind),
                )
                .map((t: any) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Asal rujukan daftar pemeriksaan">
            <select
              value={filters.referralType}
              onChange={(e) =>
                setFilters({
                  ...filters,
                  referralType: e.target.value,
                  page: 1,
                })
              }
            >
              <option value="">Semua asal</option>
              <option value="self">Datang sendiri</option>
              <option value="internal">Internal</option>
              <option value="external">Eksternal</option>
            </select>
          </Field>
          <Field label="Fasilitas pelaksana daftar pemeriksaan">
            <select
              value={filters.performerId}
              onChange={(e) =>
                setFilters({ ...filters, performerId: e.target.value, page: 1 })
              }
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
      <div className="toolbar">
        {!["laboratory", "radiology", "other"].includes(kind) && (
          <Field label="Kelompok pemeriksaan">
            <select
              value={filters.group}
              onChange={(e) =>
                setFilters({
                  ...filters,
                  group: e.target.value,
                  categoryId: "",
                  testId: "",
                  page: 1,
                })
              }
            >
              <option value="">Semua kelompok</option>
              <option value="laboratory">Laboratorium</option>
              <option value="radiology">Radiologi</option>
              <option value="other">Penunjang lain</option>
            </select>
          </Field>
        )}
        <label className="search-box">
          <Search size={18} />
          <input
            aria-label="Cari pemeriksaan"
            maxLength={200}
            placeholder="Cari nomor pemeriksaan, nomor RM, atau nama…"
            value={filters.q}
            onChange={(e) =>
              setFilters({ ...filters, q: e.target.value, page: 1 })
            }
          />
        </label>
        <select
          aria-label="Filter status"
          disabled={!!preset.status}
          value={filters.status}
          onChange={(e) =>
            setFilters({ ...filters, status: e.target.value, page: 1 })
          }
        >
          <option value="">Semua status</option>
          {Object.entries(statusText).map(([k, v]) => (
            <option value={k} key={k}>
              {v}
            </option>
          ))}
        </select>
      </div>
      {list.loading ? (
        <Loading />
      ) : list.error ? (
        <ErrorState message={list.error} retry={list.reload} />
      ) : !list.data?.items.length ? (
        <Empty>Tidak ada pemeriksaan pada filter ini.</Empty>
      ) : (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>NOMOR / WAKTU</th>
                <th>PASIEN</th>
                <th>ASAL RUJUKAN</th>
                <th>TES</th>
                <th>STATUS</th>
                <th>TINDAKAN</th>
              </tr>
            </thead>
            <tbody>
              {list.data.items.map((r: any) => (
                <tr key={r.id}>
                  <td>
                    <strong className="mono">{r.number}</strong>
                    <small>{fmt(r.examinedAt)}</small>
                  </td>
                  <td>
                    <strong>{r.patient.name}</strong>
                    <small>{r.patient.number}</small>
                  </td>
                  <td>
                    {r.referral.type === "self"
                      ? "Datang sendiri"
                      : r.referral.type === "external"
                        ? "Eksternal"
                        : "Internal"}
                    <small>{r.referral.unit ?? "—"}</small>
                  </td>
                  <td>{r._count.results} tes</td>
                  <td>
                    <Badge status={r.status} />
                  </td>
                  <td>
                    <button
                      className="text-button"
                      onClick={() => go("detail", r.id)}
                    >
                      Buka <ArrowRight size={15} />
                    </button>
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
          total={list.data.total}
          limit={10}
          onChange={(page) => setFilters({ ...filters, page })}
        />
      )}
    </section>
  );
}
export function CreateRecord({
  patientId,
  categoryId,
  examination,
  close,
}: {
  patientId?: string;
  categoryId?: string;
  examination?: ExaminationSelection;
  close: () => void;
}) {
  const { session, act, busy, go } = useApp();
  const catalog = useData("/catalog");
  const staff = useData("/staff");
  const [q, setQ] = useState("");
  const patients = useData("/patients/search", { q, limit: 30 });
  const [selectedPatient, setPatient] = useState(patientId ?? "");
  const specific = useData(patientId ? "/patients/" + patientId : null);
  const [selected, setSelected] = useState<string[]>(
    examination?.testId ? [examination.testId] : [],
  );
  const [panels, setPanels] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState(categoryId ?? "");
  const [module, setModule] = useState<ExaminationModule | "">(
    examination?.module ?? "",
  );
  const [referralType, setReferral] = useState("self");
  const [sender, setSender] = useState("");
  const [reviewer, setReviewer] = useState("");
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  useUnsaved(dirty);
  const doctors = staff.data ?? [];
  const validReviewer =
    !reviewer || doctors.some((user: any) => user.id === reviewer);
  const exit = () => {
    if (!dirty || confirm("Perubahan belum disimpan. Tutup pencatatan?"))
      close();
  };
  if (catalog.loading || staff.loading)
    return (
      <Modal title="Pencatatan pemeriksaan" close={exit}>
        <Loading />
      </Modal>
    );
  if (catalog.error || staff.error)
    return (
      <Modal title="Pencatatan pemeriksaan" close={exit}>
        <ErrorState message={catalog.error || staff.error} />
      </Modal>
    );
  return (
    <Modal title="Pencatatan pemeriksaan" close={exit}>
      <form
        data-dirty={dirty}
        onChange={() => setDirty(true)}
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          setError("");
          if (!selectedPatient || (!selected.length && !panels.length)) {
            setError("Pilih pasien dan minimal satu tes atau panel.");
            return;
          }
          if (!validReviewer) {
            setError("Pilih petugas penilai aktif dalam fasilitas Anda.");
            return;
          }
          const referral: any = { type: referralType };
          if (referralType !== "self") {
            if (sender) referral.senderOrganizationId = sender;
            for (const k of [
              "unit",
              "practitionerId",
              "letterNumber",
              "letterDate",
            ])
              if (f.get(k)) referral[k] = f.get(k);
          }
          for (const k of ["reason", "complaint", "diagnosis"])
            if (f.get(k)) referral[k] = f.get(k);
          try {
            const record = await act(
              () =>
                send("/records", {
                  patientId: selectedPatient,
                  examinedAt: new Date(
                    String(f.get("examinedAt")),
                  ).toISOString(),
                  assignedToId: f.get("assignedToId"),
                  ...(reviewer ? { reviewerId: reviewer } : {}),
                  referral,
                  clinicalInfo: String(f.get("clinicalInfo") ?? ""),
                  ...(f.get("referenceContext")
                    ? { referenceContext: String(f.get("referenceContext")) }
                    : {}),
                  testIds: selected,
                  panelIds: panels,
                }),
              "Pemeriksaan berhasil dicatat",
            );
            setDirty(false);
            close();
            go("detail", record.id, true);
          } catch (e: any) {
            setError(e.message);
          }
        }}
      >
        <div className="form-section-title">
          <span>01</span> Pasien & pemeriksaan
        </div>
        <div className="form-grid">
          <Field label="Cari pasien">
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Nama atau nomor rekam medis"
            />
          </Field>
          <Field label="Pilih pasien">
            <select
              required
              value={selectedPatient}
              onChange={(e) => setPatient(e.target.value)}
            >
              <option value="">Pilih pasien</option>
              {specific.data &&
                !patients.data?.items.some(
                  (p: any) => p.id === specific.data.id,
                ) && (
                  <option value={specific.data.id}>
                    {specific.data.name} · {specific.data.number}
                  </option>
                )}
              {patients.data?.items.map((p: any) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {p.number}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Waktu pemeriksaan">
            <input
              type="datetime-local"
              name="examinedAt"
              required
              defaultValue={new Date(
                Date.now() - new Date().getTimezoneOffset() * 60000,
              )
                .toISOString()
                .slice(0, 16)}
            />
          </Field>
          <Field label="Petugas input">
            <select
              name="assignedToId"
              required
              defaultValue={
                staff.data?.some((s: any) => s.id === session.user.id)
                  ? session.user.id
                  : staff.data?.[0]?.id
              }
            >
              {staff.data.map((s: any) => (
                <option key={s.id} value={s.id}>
                  {s.name} · {roleLabels[s.role]}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="form-section-title">
          <span>02</span> Asal rujukan
        </div>
        <Field label="Jenis kedatangan">
          <select
            value={referralType}
            onChange={(e) => setReferral(e.target.value)}
          >
            <option value="self">Datang sendiri</option>
            <option value="internal">Rujukan internal</option>
            <option value="external">Rujukan eksternal</option>
          </select>
        </Field>
        {referralType !== "self" && (
          <div className="form-grid">
            <Field label="Fasilitas pengirim">
              <select
                value={sender}
                onChange={(e) => setSender(e.target.value)}
                required={referralType === "external"}
              >
                <option value="">Pilih fasilitas</option>
                {catalog.data.organizations.map((o: any) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Poli / unit pengirim">
              <input name="unit" list="units" maxLength={200} />
              <datalist id="units">
                {[
                  "Umum",
                  "Penyakit Dalam",
                  "Anak",
                  "Kebidanan",
                  "Bedah",
                  "Saraf",
                  "Lainnya",
                ].map((s) => (
                  <option value={s} key={s} />
                ))}
              </datalist>
            </Field>
            <Field label="Dokter pengirim (opsional)">
              <select name="practitionerId" key={sender}>
                <option value="">Belum tersedia</option>
                {catalog.data.practitioners
                  .filter((p: any) => !sender || p.organizationId === sender)
                  .map((p: any) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </select>
            </Field>
            <Field label="Nomor surat rujukan">
              <input name="letterNumber" maxLength={200} />
            </Field>
            <Field label="Tanggal surat">
              <input name="letterDate" type="date" />
            </Field>
          </div>
        )}
        <div className="form-grid">
          <Field label="Alasan pemeriksaan">
            <textarea name="reason" maxLength={20000} />
          </Field>
          <Field label="Keluhan relevan">
            <textarea name="complaint" maxLength={20000} />
          </Field>
          <Field label="Diagnosis rujukan (opsional)">
            <textarea name="diagnosis" maxLength={20000} />
          </Field>
          <Field label="Informasi klinis">
            <textarea name="clinicalInfo" maxLength={20000} />
          </Field>
        </div>
        <Field
          label="Konteks nilai rujukan (opsional)"
          hint="Pilih konteks yang telah dikonfigurasi untuk tes."
        >
          <select name="referenceContext">
            <option value="">Tanpa konteks khusus</option>
            {[
              ...new Set<string>(
                catalog.data.tests.flatMap((t: any) =>
                  t.parameters
                    .flatMap((p: any) => p.references ?? [p.reference])
                    .map((r: any) => r.context)
                    .filter(Boolean),
                ),
              ),
            ].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>
        <div className="form-section-title">
          <span>03</span> Tes & panel pemeriksaan
        </div>
        <div className="toolbar">
          <label className="search-box">
            <Search size={16} />
            <input
              placeholder="Cari tes…"
              aria-label="Cari tes untuk pemeriksaan"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <select
            aria-label="Modul pemeriksaan"
            value={module}
            onChange={(e) => {
              setModule(e.target.value as ExaminationModule | "");
              setCategory("");
            }}
          >
            <option value="">Semua modul</option>
            {examinationModules.map((item) => (
              <option key={item.key} value={item.key}>
                {item.label}
              </option>
            ))}
          </select>
          <select
            aria-label="Kategori tes"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="">Semua kategori</option>
            {catalog.data.categories
              .filter(
                (c: any) =>
                  c.active &&
                  (!module ||
                    catalog.data.tests.some(
                      (t: any) =>
                        t.active &&
                        t.categoryId === c.id &&
                        matchesExaminationModule(t, module),
                    )),
              )
              .map((c: any) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </select>
        </div>
        <div className="test-picker">
          {catalog.data.tests
            .filter(
              (t: any) =>
                t.active &&
                t.category.active &&
                matchesExaminationModule(t, module || undefined) &&
                (!category || t.categoryId === category) &&
                t.name.toLowerCase().includes(search.toLowerCase()),
            )
            .map((t: any) => (
              <label
                className={selected.includes(t.id) ? "selected" : ""}
                key={t.id}
              >
                <input
                  type="checkbox"
                  checked={selected.includes(t.id)}
                  onChange={(e) =>
                    setSelected(
                      e.target.checked
                        ? [...selected, t.id]
                        : selected.filter((id) => id !== t.id),
                    )
                  }
                />
                <div>
                  <strong>{t.name}</strong>
                  <small>
                    {t.category.name} · {t.parameters.length} parameter
                  </small>
                </div>
              </label>
            ))}
        </div>
        <Field label="Panel (opsional)">
          <select
            value=""
            onChange={(e) => {
              if (e.target.value && !panels.includes(e.target.value))
                setPanels([...panels, e.target.value]);
            }}
          >
            <option value="">Tambahkan panel</option>
            {catalog.data.panels
              .filter(
                (p: any) =>
                  p.active &&
                  p.tests.every((link: any) =>
                    catalog.data.tests.some(
                      (t: any) =>
                        t.id === link.testId && t.active && t.category.active,
                    ),
                  ),
              )
              .map((p: any) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
          </select>
        </Field>
        <div className="selected-tags">
          {selected.map((id) => {
            const t = catalog.data.tests.find((t: any) => t.id === id);
            return (
              <button
                key={id}
                type="button"
                onClick={() => setSelected(selected.filter((x) => x !== id))}
              >
                {t?.name} ×
              </button>
            );
          })}
          {panels.map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => setPanels(panels.filter((x) => x !== id))}
            >
              {catalog.data.panels.find((p: any) => p.id === id)?.name} ×
            </button>
          ))}
        </div>
        <small className="muted">
          {selected.length} tes dan {panels.length} panel dipilih. Tes yang sama
          dicatat satu kali.
        </small>
        <Field
          label="Petugas penilai"
          hint="Petugas yang dipilih menerima hasil untuk penilaian, diagnosis, rekomendasi tindakan dan verifikasi."
        >
          <select
            value={reviewer}
            onChange={(e) => setReviewer(e.target.value)}
          >
            <option value="">Belum ditentukan</option>
            {!validReviewer && (
              <option value={reviewer}>
                Petugas penilai sebelumnya tidak aktif
              </option>
            )}
            {doctors.map((doctor: any) => (
              <option key={doctor.id} value={doctor.id}>
                {doctor.name}
              </option>
            ))}
          </select>
        </Field>
        {!validReviewer && (
          <ErrorState message="Pilih petugas penilai aktif." />
        )}
        {error && <ErrorState message={error} />}
        <div className="form-footer">
          <button type="button" onClick={exit}>
            Batal
          </button>
          <button className="primary" disabled={busy || !validReviewer}>
            <Plus size={16} />
            {busy ? "Menyimpan…" : "Buat Catatan Pemeriksaan"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
