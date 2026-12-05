import { useState } from "react";
import { ArrowLeft, ArrowRight, Plus, Search, UserRound } from "lucide-react";
import { z } from "zod";
import { send } from "./api";
import { DateRangeFilter } from "./DateRangeFilter";
import {
  Badge,
  Empty,
  ErrorState,
  Field,
  fmt,
  Loading,
  Modal,
  Pager,
  PatientIdentity,
  sexText,
  useApp,
  useData,
  useUnsaved,
} from "./ui";
export function PatientsPage({
  patientId,
  submodule = "registry",
}: {
  patientId?: string;
  submodule?: string;
}) {
  const { allowed, go } = useApp();
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [show, setShow] = useState(false);
  const list = useData(
    submodule === "duplicates"
      ? "/patients/duplicate-search"
      : "/patients/search",
    { q, page, limit: 10 },
  );
  if (patientId) return <PatientHistory patientId={patientId} />;
  return (
    <section className="surface">
      <div className="section-heading">
        <div>
          <h2>
            {submodule === "duplicates"
              ? "Kemungkinan pasien ganda"
              : submodule === "history"
                ? "Pilih pasien untuk melihat riwayat"
                : "Daftar pasien"}
          </h2>
          <p>
            {submodule === "duplicates"
              ? "Nama dan tanggal lahir yang sama atau identitas yang sama perlu ditinjau. Tidak ada penggabungan otomatis."
              : "Nomor rekam medis unik untuk setiap pasien."}
          </p>
        </div>
        {allowed("patient.write") && (
          <button className="primary" onClick={() => setShow(true)}>
            <Plus size={16} />
            Pasien Baru
          </button>
        )}
      </div>
      <div className="toolbar">
        <label className="search-box">
          <Search size={18} />
          <input
            aria-label="Cari pasien"
            maxLength={200}
            placeholder="Cari nama, nomor rekam medis, atau identitas…"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
          />
        </label>
        <span className="muted">{list.data?.total ?? 0} pasien</span>
      </div>
      {list.loading ? (
        <Loading />
      ) : list.error ? (
        <ErrorState message={list.error} retry={list.reload} />
      ) : !list.data?.items.length ? (
        !q.trim() && submodule === "registry" ? (
          <Empty
            title="Belum ada pasien"
            action={
              allowed("patient.write") && (
                <button className="primary" onClick={() => setShow(true)}>
                  <Plus size={16} /> Tambah pasien pertama
                </button>
              )
            }
          >
            Tambahkan identitas pasien untuk memulai pemeriksaan.
          </Empty>
        ) : (
          <Empty>Tidak ada pasien yang cocok. Coba kata pencarian lain.</Empty>
        )
      ) : (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>PASIEN</th>
                <th>NOMOR REKAM MEDIS</th>
                <th>TANGGAL LAHIR</th>
                <th>JENIS KELAMIN</th>
                <th>TINDAKAN</th>
              </tr>
            </thead>
            <tbody>
              {list.data.items.map((p: any) => (
                <tr key={p.id}>
                  <td>
                    <div className="cell-person">
                      <UserRound size={19} />
                      <strong>{p.name}</strong>
                    </div>
                  </td>
                  <td className="mono">{p.number}</td>
                  <td>{new Date(p.birthDate).toLocaleDateString("id-ID")}</td>
                  <td>{sexText[p.sex]}</td>
                  <td>
                    <button
                      className="text-button"
                      onClick={() => go("patients", p.id)}
                    >
                      Riwayat <ArrowRight size={15} />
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
          page={page}
          total={list.data.total}
          limit={10}
          onChange={setPage}
        />
      )}{" "}
      {show && (
        <PatientForm
          close={() => setShow(false)}
          done={() => {
            list.reload();
            setShow(false);
          }}
        />
      )}
    </section>
  );
}
function PatientForm({
  close,
  done,
  patient,
}: {
  close: () => void;
  done: () => void;
  patient?: any;
}) {
  const { act, busy } = useApp();
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  const [duplicates, setDuplicates] = useState<any[] | null>(null);
  const [reviewed, setReviewed] = useState(false);
  useUnsaved(dirty);
  const exit = () => {
    if (!dirty || confirm("Perubahan belum disimpan. Tutup formulir?")) close();
  };
  return (
    <Modal
      title={patient ? "Ubah identitas pasien" : "Pasien baru"}
      close={exit}
    >
      <form
        data-dirty={dirty}
        onChange={() => {
          setDirty(true);
          setDuplicates(null);
          setReviewed(false);
        }}
        onSubmit={async (e) => {
          e.preventDefault();
          setError("");
          const f = new FormData(e.currentTarget);
          const b = Object.fromEntries(
            [
              "name",
              "identity",
              "birthDate",
              "sex",
              "address",
              "contact",
              "guardian",
            ]
              .map((k) => [k, String(f.get(k) ?? "")])
              .filter(
                ([k, v]) =>
                  v !== "" || ["name", "birthDate", "sex"].includes(k),
              ),
          );
          const valid = z
            .object({
              name: z.string().trim().min(2).max(200),
              birthDate: z.iso.date(),
              sex: z.enum(["male", "female", "other", "unknown"]),
            })
            .safeParse(b);
          if (!valid.success) {
            setError("Lengkapi nama, tanggal lahir, dan jenis kelamin.");
            return;
          }
          try {
            if (!patient && !reviewed) {
              const d = await send("/patients/duplicates", b);
              if (d.length) {
                setDuplicates(d);
                return;
              }
            }
            await act(
              () =>
                send(
                  patient ? "/patients/" + patient.id : "/patients",
                  patient ? { ...b, revision: patient.revision } : b,
                  patient ? "PATCH" : "POST",
                ),
              "Identitas pasien tersimpan",
            );
            setDirty(false);
            done();
          } catch (e: any) {
            setError(e.message);
          }
        }}
      >
        <div className="form-grid">
          <Field label="Nama pasien">
            <input
              name="name"
              required
              maxLength={200}
              defaultValue={patient?.name}
            />
          </Field>
          <Field label="Nomor identitas (opsional)">
            <input
              name="identity"
              maxLength={50}
              defaultValue={patient?.identity}
            />
          </Field>
          <Field label="Tanggal lahir">
            <input
              name="birthDate"
              type="date"
              required
              max={localToday()}
              defaultValue={patient?.birthDate?.slice(0, 10)}
            />
          </Field>
          <Field label="Jenis kelamin">
            <select name="sex" defaultValue={patient?.sex ?? "unknown"}>
              {Object.entries(sexText).map(([k, v]) => (
                <option value={k} key={k}>
                  {v}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Kontak (opsional)">
            <input
              name="contact"
              maxLength={100}
              defaultValue={patient?.contact}
            />
          </Field>
          <Field label="Wali (opsional)">
            <input
              name="guardian"
              maxLength={200}
              defaultValue={patient?.guardian}
            />
          </Field>
        </div>
        <Field label="Alamat (opsional)">
          <textarea
            name="address"
            defaultValue={patient?.address}
            maxLength={20000}
          />
        </Field>
        {duplicates && (
          <div className="warning">
            <strong>Kemungkinan pasien ganda</strong>
            {duplicates.map((p) => (
              <p key={p.id}>
                {p.name} · {p.number}
              </p>
            ))}
            <label className="checkbox">
              <input
                type="checkbox"
                checked={reviewed}
                onChange={(e) => {
                  e.stopPropagation();
                  setReviewed(e.target.checked);
                }}
              />
              Saya telah meninjau dan tetap membuat pasien baru.
            </label>
          </div>
        )}
        {error && <ErrorState message={error} />}
        <div className="form-footer">
          <button type="button" onClick={exit}>
            Batal
          </button>
          <button
            className="primary"
            disabled={busy || (!!duplicates && !reviewed)}
          >
            {busy ? "Menyimpan…" : "Simpan Pasien"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
function PatientHistory({ patientId }: { patientId: string }) {
  const { go, allowed, createExam } = useApp();
  const patient = useData("/patients/" + patientId);
  const [filters, setFilters] = useState<any>({ page: 1, limit: 10 });
  const filtered = useData(
    allowed("medical.read")
      ? "/history/" +
          patientId +
          "?" +
          new URLSearchParams(
            Object.entries(filters)
              .filter(([, v]) => v !== "" && v !== undefined)
              .map(([k, v]) => [k, String(v)]),
          )
      : null,
  );
  const catalog = useData("/catalog");
  const [edit, setEdit] = useState(false);
  if (patient.loading) return <Loading />;
  if (patient.error)
    return <ErrorState message={patient.error} retry={patient.reload} />;
  return (
    <>
      <button className="text-button back" onClick={() => go("patients")}>
        <ArrowLeft size={16} />
        Daftar pasien
      </button>
      <PatientIdentity patient={patient.data} />
      <div className="toolbar">
        <div>
          <strong>Riwayat pemeriksaan</strong>
          <small className="muted">
            {" "}
            Identitas dan hasil sesuai catatan yang tersimpan.
          </small>
        </div>
        <div className="button-row">
          {allowed("patient.write") && (
            <button onClick={() => setEdit(true)}>Ubah Identitas</button>
          )}
          {allowed("record.create") && (
            <button className="primary" onClick={() => createExam(patientId)}>
              <Plus size={16} />
              Catat Pemeriksaan
            </button>
          )}
        </div>
      </div>
      {!allowed("medical.read") ? (
        <Empty>
          Riwayat hasil tersedia bagi pengguna dengan kewenangan baca medis.
        </Empty>
      ) : (
        <>
          <section className="surface">
            <DateRangeFilter
              value={{ from: filters.from ?? "", to: filters.to ?? "" }}
              onChange={(range) =>
                setFilters({ ...filters, ...range, page: 1 })
              }
              fromLabel="Dari tanggal"
              toLabel="Sampai tanggal"
            />
            <div className="filter-grid">
              <Field label="Jenis tes">
                <select
                  value={filters.testId ?? ""}
                  onChange={(e) =>
                    setFilters({ ...filters, testId: e.target.value, page: 1 })
                  }
                >
                  <option value="">Semua tes</option>
                  {catalog.data?.tests.map((t: any) => (
                    <option value={t.id} key={t.id}>
                      {t.name}
                      {t.active ? "" : " (nonaktif)"}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Kategori">
                <select
                  value={filters.categoryId ?? ""}
                  onChange={(e) =>
                    setFilters({
                      ...filters,
                      categoryId: e.target.value,
                      page: 1,
                    })
                  }
                >
                  <option value="">Semua kategori</option>
                  {catalog.data?.categories.map((c: any) => (
                    <option value={c.id} key={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Asal rujukan">
                <select
                  value={filters.referralType ?? ""}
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
              <Field label="Fasilitas pelaksana">
                <select
                  value={filters.performerId ?? ""}
                  onChange={(e) =>
                    setFilters({
                      ...filters,
                      performerId: e.target.value,
                      page: 1,
                    })
                  }
                >
                  <option value="">Semua fasilitas</option>
                  {catalog.data?.organizations.map((o: any) => (
                    <option value={o.id} key={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            {filtered.loading ? (
              <Loading />
            ) : filtered.error ? (
              <ErrorState message={filtered.error} retry={filtered.reload} />
            ) : !filtered.data?.items.length ? (
              <Empty>Belum ada riwayat pada filter ini.</Empty>
            ) : (
              <div className="timeline">
                {filtered.data.items.map((r: any) => (
                  <div className="timeline-entry" key={r.id}>
                    <div className="timeline-marker" />
                    <div>
                      <div className="button-row">
                        <strong>{r.number}</strong>
                        <Badge status={r.status} />
                      </div>
                      <p>
                        {r.results.map((t: any) => t.snapshot.name).join(" · ")}
                      </p>
                      <small>
                        {fmt(r.examinedAt)} ·{" "}
                        {r.referral.type === "self"
                          ? "Datang sendiri"
                          : (r.referral.unit ??
                            (r.referral.type === "external"
                              ? "Rujukan eksternal"
                              : "Rujukan internal"))}
                      </small>
                    </div>
                    <button onClick={() => go("detail", r.id)}>
                      Lihat Laporan
                    </button>
                  </div>
                ))}
              </div>
            )}
            {filtered.data && (
              <Pager
                page={filters.page}
                total={filtered.data.total}
                limit={10}
                onChange={(page) => setFilters({ ...filters, page })}
              />
            )}
          </section>
          {filtered.data?.series
            ?.filter((s: any) => s.points.length > 1)
            .map((s: any) => (
              <Trend key={s.id} series={s} />
            ))}
        </>
      )}
      {edit && (
        <PatientForm
          patient={patient.data}
          close={() => setEdit(false)}
          done={() => {
            setEdit(false);
            patient.reload();
          }}
        />
      )}
    </>
  );
}
function Trend({ series: s }: { series: any }) {
  const vals = s.points.map((p: any) => p.value);
  const low = Math.min(...vals);
  const high = Math.max(...vals);
  const dates = s.points.map((p: any) => Date.parse(p.date));
  const first = dates[0],
    last = dates[dates.length - 1];
  const pts = s.points.map((p: any, i: number) => [
    first === last ? 300 : 30 + ((dates[i] - first) * 540) / (last - first),
    130 - ((p.value - low) * 90) / (high - low || 1),
  ]);
  return (
    <section className="surface trend">
      <h2>
        {s.testName}: {s.parameter} · {s.unit}
      </h2>
      <p>
        Metode: {s.method}. Fasilitas: {s.performerName}.{" "}
        {s.instrument ? "Alat: " + s.instrument + ". " : ""}
        {s.referenceContext ? "Konteks: " + s.referenceContext + ". " : ""}
        Metode, satuan, alat, fasilitas atau konteks berbeda ditampilkan
        terpisah.
      </p>
      <svg
        viewBox="0 0 600 175"
        role="img"
        aria-label={"Grafik " + s.parameter}
      >
        <line x1="30" y1="140" x2="570" y2="140" stroke="#cbd5e1" />
        <polyline
          points={pts.map((p: any) => p.join(",")).join(" ")}
          fill="none"
          stroke="#137d80"
          strokeWidth="3"
        />
        {pts.map((p: any, i: number) => (
          <g key={i}>
            <circle cx={p[0]} cy={p[1]} r="5" fill="#137d80" />
            <title>
              {fmt(s.points[i].date)}: {vals[i]} {s.unit}
            </title>
            {pts.length <= 8 && (
              <text x={p[0]} y={p[1] - 12} textAnchor="middle" fontSize="12">
                {vals[i]}
              </text>
            )}
            {(i === 0 || i === pts.length - 1) && (
              <text x={p[0]} y="165" textAnchor="middle" fontSize="10">
                {new Date(s.points[i].date).toLocaleDateString("id-ID")}
              </text>
            )}
          </g>
        ))}
      </svg>
      <details>
        <summary>Lihat {s.points.length} nilai pada grafik</summary>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>WAKTU PEMERIKSAAN</th>
                <th>NILAI</th>
                <th>SATUAN</th>
              </tr>
            </thead>
            <tbody>
              {s.points.map((p: any, i: number) => (
                <tr key={p.recordId + "-" + i}>
                  <td>{fmt(p.date)}</td>
                  <td>{p.value}</td>
                  <td>{s.unit}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
function localToday() {
  const d = new Date();
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}
