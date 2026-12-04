import { useState } from "react";
import { Pencil, Plus, Search, Trash2 } from "lucide-react";
import { send } from "./api";
import { DeleteMaster, type MasterKind } from "./DeleteMaster";
import {
  Empty,
  Field,
  Loading,
  ErrorState,
  Modal,
  Pager,
  useApp,
  useData,
  useUnsaved,
} from "./ui";
const defaultParameter = (i: number) => ({
  key: "p" + i,
  name: "",
  type: "number",
  unit: "",
  method: "",
  reference: { kind: "na" },
});
const kinds: Record<string, string> = {
  number: "Angka",
  qualitative: "Kategori / kualitatif",
  text: "Teks pendek",
  narrative: "Narasi",
  microbiology: "Organisme & kepekaan",
  serial: "Seri waktu",
};
export function MasterPage({
  initialTab = "tests",
  categoryId,
}: {
  initialTab?: string;
  categoryId?: string;
}) {
  const { allowed, go } = useApp();
  const state = useData("/catalog");
  const tab = initialTab;
  const editable = allowed(
    ["tests", "categories", "panels", "templates"].includes(tab)
      ? "catalog.examinations.write"
      : "catalog.write",
  );
  const [q, setQ] = useState("");
  const [requestedPage, setPage] = useState(1);
  const [editing, setEditing] = useState<any>(null);
  const [deleting, setDeleting] = useState<any>(null);
  const tabs = [
    ["tests", "Tes Pemeriksaan"],
    ["categories", "Kategori"],
    ["panels", "Panel"],
    ["templates", "Templat"],
    ["organizations", "Fasilitas"],
    ["practitioners", "Praktisi"],
    ...(allowed("critical.approve") ? [["critical", "Aturan Kritis"]] : []),
  ];
  if (state.loading) return <Loading />;
  if (state.error)
    return <ErrorState message={state.error} retry={state.reload} />;
  const entries = (state.data[tab] ?? []).filter(
    (x: any) =>
      (!categoryId || tab !== "tests" || x.categoryId === categoryId) &&
      (x.name.toLowerCase().includes(q.toLowerCase()) ||
        x.code?.toLowerCase().includes(q.toLowerCase())),
  );
  const page = Math.min(
    requestedPage,
    Math.max(1, Math.ceil(entries.length / 15)),
  );
  return (
    <>
      {tab === "critical" ? (
        <CriticalRules catalog={state.data} />
      ) : (
        <section className="surface">
          <div className="section-heading">
            <div>
              <h2>{tabs.find((t) => t[0] === tab)?.[1]}</h2>
              <p>
                Definisi DEMO dapat dikembangkan dan dinonaktifkan tanpa
                menghapus riwayat.
              </p>
            </div>
            {editable && (
              <button
                className="primary"
                onClick={() =>
                  setEditing(
                    tab === "tests" && categoryId ? { categoryId } : {},
                  )
                }
              >
                <Plus size={16} />
                Tambah{" "}
                {
                  (
                    {
                      tests: "Tes",
                      categories: "Kategori",
                      panels: "Panel",
                      templates: "Templat",
                      organizations: "Fasilitas",
                      practitioners: "Praktisi",
                    } as any
                  )[tab]
                }
              </button>
            )}
          </div>
          {tab === "tests" && categoryId && (
            <div className="toolbar">
              <span className="badge neutral">
                Kategori:{" "}
                {
                  state.data.categories.find((c: any) => c.id === categoryId)
                    ?.name
                }
              </span>
              <button
                onClick={() =>
                  go("master", undefined, false, { submodule: "tests" })
                }
              >
                Hapus filter kategori
              </button>
            </div>
          )}
          <div className="toolbar">
            <label className="search-box">
              <Search size={16} />
              <input
                placeholder="Cari master…"
                aria-label="Cari master"
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setPage(1);
                }}
              />
            </label>
          </div>
          {!entries.length ? (
            <Empty>Belum ada master yang cocok.</Empty>
          ) : (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>NAMA / KODE</th>
                    <th>RINCIAN</th>
                    <th>STATUS</th>
                    <th>TINDAKAN</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.slice((page - 1) * 15, page * 15).map((x: any) => (
                    <tr key={x.id}>
                      <td>
                        <strong>{x.name}</strong>
                        <small className="mono">
                          {x.code ?? x.profession ?? x.kind}
                        </small>
                      </td>
                      <td>
                        {tab === "tests"
                          ? x.category.name +
                            " · " +
                            x.parameters.length +
                            " parameter · v" +
                            x.version
                          : tab === "panels"
                            ? x.tests.length + " tes"
                            : tab === "templates"
                              ? x.fields.length + " parameter · v" + x.version
                              : "—"}
                      </td>
                      <td>
                        <span
                          className={
                            "badge " +
                            (x.active === false ? "cancelled" : "neutral")
                          }
                        >
                          {x.active === false ? "Nonaktif" : "Aktif"}
                          {x.demo ? " · DEMO" : ""}
                        </span>
                      </td>
                      <td>
                        {editable &&
                          [
                            "tests",
                            "categories",
                            "panels",
                            "templates",
                            "organizations",
                            "practitioners",
                          ].includes(tab) && (
                            <button
                              className="text-button"
                              onClick={() => setEditing(x)}
                            >
                              <Pencil size={15} />
                              Ubah
                            </button>
                          )}
                        {editable &&
                          [
                            "tests",
                            "categories",
                            "panels",
                            "templates",
                          ].includes(tab) && (
                            <button
                              className="text-button danger-text"
                              onClick={() => setDeleting(x)}
                            >
                              <Trash2 size={15} />
                              Hapus
                            </button>
                          )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Pager
            page={page}
            total={entries.length}
            limit={15}
            onChange={setPage}
          />
        </section>
      )}
      {editing && (
        <MasterForm
          kind={tab}
          item={editing}
          catalog={state.data}
          close={() => setEditing(null)}
          done={() => {
            state.reload();
            setEditing(null);
          }}
        />
      )}
      {!editable && tab !== "critical" && (
        <p className="muted">
          Anda memiliki akses baca katalog. Perubahan master dilakukan petugas
          yang berwenang.
        </p>
      )}
      {deleting && (
        <DeleteMaster
          kind={tab as MasterKind}
          item={deleting}
          catalog={state.data}
          close={() => setDeleting(null)}
          done={() => {
            setDeleting(null);
            state.reload();
          }}
        />
      )}
    </>
  );
}
function MasterForm({
  kind,
  item,
  catalog,
  close,
  done,
}: {
  kind: string;
  item: any;
  catalog: any;
  close: () => void;
  done: () => void;
}) {
  const { act, busy } = useApp();
  const [parameters, setParameters] = useState<any[]>(
    structuredClone(item.parameters ?? item.fields ?? [defaultParameter(1)]),
  );
  const [category, setCategory] = useState(
    item.categoryId ?? catalog.categories.find((c: any) => c.active)?.id ?? "",
  );
  const [template, setTemplate] = useState(
    catalog.templates.some((t: any) => t.id === item.templateId && t.active)
      ? item.templateId
      : "",
  );
  const [testIds, setTestIds] = useState<string[]>(
    item.tests
      ?.map((t: any) => t.testId)
      .filter((testId: string) =>
        catalog.tests.some(
          (t: any) => t.id === testId && t.active && t.category.active,
        ),
      ) ?? [],
  );
  const [specimens, setSpecimens] = useState<string[]>(
    item.allowedSpecimens ?? [],
  );
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  useUnsaved(dirty);
  const exit = () => {
    if (!dirty || confirm("Perubahan belum disimpan. Tutup master?")) close();
  };
  const labels: any = {
    tests: "Tes",
    categories: "Kategori",
    panels: "Panel",
    templates: "Templat",
    organizations: "Fasilitas",
    practitioners: "Praktisi",
  };
  return (
    <Modal title={(item.id ? "Ubah " : "Tambah ") + labels[kind]} close={exit}>
      <form
        data-dirty={dirty}
        onChange={() => setDirty(true)}
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          setError("");
          const body: any = { name: f.get("name") };
          if (
            (!item.id || kind === "tests") &&
            !["organizations", "practitioners"].includes(kind)
          )
            body.code = f.get("code");
          if (item.id && !["organizations", "practitioners"].includes(kind))
            body.active = f.get("active") === "on";
          if (kind === "categories" && !item.id) body.group = f.get("group");
          if (kind === "organizations") body.kind = f.get("kind");
          if (kind === "practitioners") {
            body.profession = f.get("profession");
            body.organizationId = f.get("organizationId");
          }
          if (kind === "panels") {
            body.testIds = testIds;
            if (item.id) body.version = item.version;
          }
          if (kind === "templates") {
            body.fields = cleanParameters(parameters);
            if (item.id) body.version = item.version;
          }
          if (kind === "tests") {
            if (item.id) body.version = item.version;
            body.categoryId = category;
            body.parameters = cleanParameters(parameters);
            body.allowedSpecimens =
              catalog.categories.find((c: any) => c.id === category)?.group ===
              "laboratory"
                ? specimens
                : [];
            if (template) body.templateId = template;
            if (f.get("method")) body.method = f.get("method");
            if (f.get("instrument")) body.instrument = f.get("instrument");
            if (f.get("externalCode"))
              body.externalCode = f.get("externalCode");
          }
          act(
            () =>
              send(
                "/catalog/" + kind + (item.id ? "/" + item.id : ""),
                body,
                item.id ? "PATCH" : "POST",
              ),
            "Master tersimpan",
          )
            .then(() => {
              setDirty(false);
              done();
            })
            .catch((error: any) => setError(error.message));
        }}
      >
        <div className="form-grid">
          <Field label="Nama">
            <input
              name="name"
              defaultValue={item.name}
              required
              maxLength={200}
            />
          </Field>
          {!["organizations", "practitioners"].includes(kind) && (
            <Field label="Kode internal">
              <input
                name="code"
                defaultValue={item.code}
                required
                maxLength={200}
                disabled={!!item.id && kind !== "tests"}
              />
            </Field>
          )}
        </div>
        {item.id && !["organizations", "practitioners"].includes(kind) && (
          <label className="checkbox">
            <input name="active" type="checkbox" defaultChecked={item.active} />
            Aktif untuk pencatatan baru
          </label>
        )}
        {kind === "categories" && !item.id && (
          <Field label="Kelompok pemeriksaan">
            <select name="group">
              <option value="laboratory">Laboratorium</option>
              <option value="radiology">Radiologi</option>
              <option value="other">Penunjang lain</option>
            </select>
          </Field>
        )}
        {kind === "organizations" && (
          <Field label="Jenis fasilitas">
            <select name="kind" defaultValue={item.kind ?? "partner"}>
              <option value="partner">Fasilitas mitra</option>
              <option value="referrer">Fasilitas pengirim</option>
              <option value="recorder">Fasilitas pencatat</option>
            </select>
          </Field>
        )}
        {kind === "practitioners" && (
          <div className="form-grid">
            <Field label="Profesi">
              <input
                name="profession"
                defaultValue={item.profession}
                required
              />
            </Field>
            <Field label="Fasilitas">
              <select name="organizationId" defaultValue={item.organizationId}>
                {catalog.organizations.map((o: any) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        )}
        {kind === "tests" && (
          <>
            <div className="form-grid">
              <Field label="Kategori">
                <select
                  value={category}
                  onChange={(e) => {
                    setCategory(e.target.value);
                    setSpecimens([]);
                  }}
                >
                  {catalog.categories
                    .filter((c: any) => c.active || c.id === item.categoryId)
                    .map((c: any) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
              </Field>
              <Field label="Templat hasil (opsional)">
                <select
                  value={template}
                  onChange={(e) => {
                    setTemplate(e.target.value);
                    const t = catalog.templates.find(
                      (t: any) => t.id === e.target.value,
                    );
                    if (t) setParameters(structuredClone(t.fields));
                  }}
                >
                  <option value="">Parameter khusus tes ini</option>
                  {catalog.templates
                    .filter((t: any) => t.active)
                    .map((t: any) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                </select>
              </Field>
              <Field label="Metode tes (opsional)">
                <input
                  name="method"
                  defaultValue={item.method}
                  maxLength={200}
                />
              </Field>
              <Field label="Alat pemeriksaan (opsional)">
                <input
                  name="instrument"
                  defaultValue={item.instrument}
                  maxLength={200}
                />
              </Field>
              <Field
                label="Kode terminologi eksternal (opsional)"
                hint="Isi hanya kode resmi yang telah diverifikasi."
              >
                <input
                  name="externalCode"
                  defaultValue={item.externalCode}
                  maxLength={200}
                />
              </Field>
            </div>
            {catalog.categories.find((c: any) => c.id === category)?.group ===
              "laboratory" && (
              <>
                <p>Jenis spesimen yang diperbolehkan:</p>
                <div className="checkbox-grid">
                  {catalog.specimenTypes.map((s: string) => (
                    <label key={s} className="checkbox">
                      <input
                        type="checkbox"
                        checked={specimens.includes(s)}
                        onChange={(e) =>
                          setSpecimens(
                            e.target.checked
                              ? [...specimens, s]
                              : specimens.filter((x) => x !== s),
                          )
                        }
                      />
                      {s}
                    </label>
                  ))}
                </div>
              </>
            )}
          </>
        )}
        {["tests", "templates"].includes(kind) && (
          <ParameterDesigner
            parameters={parameters}
            change={(p) => {
              setParameters(p);
              setDirty(true);
            }}
          />
        )}
        {kind === "panels" && (
          <>
            <p>Keanggotaan panel</p>
            <div className="test-picker">
              {catalog.tests
                .filter((t: any) => t.active && t.category.active)
                .map((t: any) => (
                  <label key={t.id}>
                    <input
                      type="checkbox"
                      checked={testIds.includes(t.id)}
                      onChange={(e) =>
                        setTestIds(
                          e.target.checked
                            ? [...testIds, t.id]
                            : testIds.filter((id) => id !== t.id),
                        )
                      }
                    />
                    <strong>{t.name}</strong>
                  </label>
                ))}
            </div>
          </>
        )}
        {error && <ErrorState message={error} />}
        <div className="form-footer">
          <button type="button" onClick={exit}>
            Batal
          </button>
          <button
            className="primary"
            disabled={busy || (kind === "panels" && !testIds.length)}
          >
            Simpan {labels[kind]}
          </button>
        </div>
      </form>
    </Modal>
  );
}
const cleanParameters = (list: any[]) =>
  list.map((p) =>
    p.choices
      ? {
          ...p,
          choices: p.choices
            .map((c: string) => c.trim())
            .filter((c: string) => c !== ""),
        }
      : p,
  );
function ParameterDesigner({
  parameters,
  change,
}: {
  parameters: any[];
  change: (p: any[]) => void;
}) {
  const update = (i: number, patch: any) =>
    change(parameters.map((p, n) => (i === n ? { ...p, ...patch } : p)));
  return (
    <div className="parameter-designer">
      <div className="form-section-title">Parameter & nilai rujukan</div>
      {parameters.map((p, i) => (
        <div className="designer-row" key={i}>
          <div className="form-grid">
            <Field label="Kode parameter">
              <input
                required
                pattern="[a-zA-Z0-9_-]+"
                value={p.key}
                onChange={(e) => update(i, { key: e.target.value })}
              />
            </Field>
            <Field label="Nama parameter">
              <input
                required
                value={p.name}
                onChange={(e) => update(i, { name: e.target.value })}
              />
            </Field>
            <Field label="Bentuk hasil">
              <select
                value={p.type}
                onChange={(e) => update(i, { type: e.target.value })}
              >
                {Object.entries(kinds).map(([k, l]) => (
                  <option value={k} key={k}>
                    {l}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Satuan">
              <input
                value={p.unit}
                onChange={(e) => update(i, { unit: e.target.value })}
              />
            </Field>
            <Field label="Metode parameter">
              <input
                value={p.method}
                onChange={(e) => update(i, { method: e.target.value })}
              />
            </Field>
          </div>
          {p.type === "qualitative" && (
            <Field label="Pilihan kategori (satu per baris)">
              <textarea
                value={(p.choices ?? []).join("\n")}
                onChange={(e) =>
                  update(i, {
                    choices: e.target.value.split("\n"),
                  })
                }
              />
            </Field>
          )}
          <ReferenceDesigner
            rules={p.references ?? [p.reference]}
            change={(rules) => update(i, { references: rules })}
          />
          <button
            type="button"
            disabled={parameters.length === 1}
            onClick={() => change(parameters.filter((_, n) => n !== i))}
          >
            <Trash2 size={14} />
            Hapus Parameter
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={() =>
          change([...parameters, defaultParameter(parameters.length + 1)])
        }
      >
        <Plus size={16} />
        Tambah Parameter
      </button>
    </div>
  );
}
function ReferenceDesigner({
  rules,
  change,
}: {
  rules: any[];
  change: (r: any[]) => void;
}) {
  const patch = (i: number, v: any) =>
    change(rules.map((r, n) => (i === n ? { ...r, ...v } : r)));
  return (
    <fieldset>
      <legend>Aturan nilai rujukan</legend>
      <p className="muted">
        Usia menggunakan satuan kalender yang telah lengkap. Jika beberapa
        aturan cocok, prioritas tertinggi dipilih; prioritas yang sama ditolak.
      </p>
      {rules.map((r, i) => (
        <div className="designer-row" key={i}>
          <div className="form-grid">
            <Field label="Bentuk nilai rujukan">
              <select
                value={r.kind}
                onChange={(e) => patch(i, { kind: e.target.value })}
              >
                <option value="na">Belum dikonfigurasi / tidak berlaku</option>
                <option value="numeric">Numerik</option>
                <option value="text">Teks</option>
              </select>
            </Field>
            <Field label="Prioritas">
              <input
                type="number"
                min="0"
                max="1000"
                value={r.priority ?? 0}
                onChange={(e) => patch(i, { priority: Number(e.target.value) })}
              />
            </Field>
            {r.kind === "numeric" &&
              ["low", "high"].map((k) => (
                <Field
                  key={k}
                  label={k === "low" ? "Batas bawah" : "Batas atas"}
                >
                  <input
                    type="number"
                    step="any"
                    value={r[k] ?? ""}
                    onChange={(e) =>
                      patch(i, {
                        [k]:
                          e.target.value === ""
                            ? undefined
                            : Number(e.target.value),
                      })
                    }
                  />
                </Field>
              ))}
            {r.kind === "text" && (
              <Field label="Teks nilai rujukan">
                <input
                  required
                  value={r.text ?? ""}
                  onChange={(e) => patch(i, { text: e.target.value })}
                />
              </Field>
            )}
            <Field label="Satuan usia">
              <select
                value={r.ageUnit ?? "years"}
                onChange={(e) => patch(i, { ageUnit: e.target.value })}
              >
                <option value="years">Tahun</option>
                <option value="months">Bulan</option>
                <option value="weeks">Minggu</option>
                <option value="days">Hari</option>
              </select>
            </Field>
            {["ageMin", "ageMax"].map((k) => (
              <Field
                key={k}
                label={k === "ageMin" ? "Usia minimum" : "Usia maksimum"}
              >
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={r[k] ?? ""}
                  onChange={(e) =>
                    patch(i, {
                      [k]:
                        e.target.value === ""
                          ? undefined
                          : Number(e.target.value),
                    })
                  }
                />
              </Field>
            ))}
            <Field label="Jenis kelamin rujukan">
              <select
                value={r.sex ?? ""}
                onChange={(e) => patch(i, { sex: e.target.value || undefined })}
              >
                <option value="">Semua</option>
                <option value="male">Laki-laki</option>
                <option value="female">Perempuan</option>
                <option value="other">Lainnya</option>
                <option value="unknown">Belum diketahui</option>
              </select>
            </Field>
            {["instrument", "method", "context"].map((k) => (
              <Field
                key={k}
                label={
                  {
                    instrument: "Alat",
                    method: "Metode",
                    context: "Konteks nilai rujukan",
                  }[k]!
                }
              >
                <input
                  value={r[k] ?? ""}
                  maxLength={200}
                  onChange={(e) =>
                    patch(i, { [k]: e.target.value || undefined })
                  }
                />
              </Field>
            ))}
          </div>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={r.ageMaxExclusive ?? false}
              onChange={(e) => patch(i, { ageMaxExclusive: e.target.checked })}
            />
            Batas usia maksimum tidak termasuk
          </label>
          <button
            type="button"
            disabled={rules.length === 1}
            onClick={() => change(rules.filter((_, n) => n !== i))}
          >
            Hapus aturan rujukan
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={() =>
          change([...rules, { kind: "na", priority: rules.length }])
        }
      >
        Tambah aturan rujukan
      </button>
    </fieldset>
  );
}
function CriticalRules({ catalog }: { catalog: any }) {
  const { act, busy } = useApp();
  const rules = useData("/catalog/critical-rules");
  const [show, setShow] = useState(false);
  const [testId, setTest] = useState("");
  const [parameter, setParameter] = useState("");
  const t = catalog.tests.find((t: any) => t.id === testId);
  const p = t?.parameters.find((p: any) => p.key === parameter);
  return (
    <section className="surface">
      <div className="section-heading">
        <div>
          <h2>Aturan hasil kritis</h2>
          <p>
            Ambang dikonfigurasi dan disetujui penanggung jawab; tidak ada
            ambang bawaan.
          </p>
        </div>
        <button className="primary" onClick={() => setShow(true)}>
          <Plus size={16} />
          Tambah Aturan
        </button>
      </div>
      {rules.loading ? (
        <Loading />
      ) : rules.error ? (
        <ErrorState message={rules.error} />
      ) : !rules.data?.length ? (
        <Empty>Belum ada aturan kritis yang dikonfigurasi.</Empty>
      ) : (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>TES / PARAMETER</th>
                <th>AMBANG</th>
                <th>KONTEKS</th>
                <th>STATUS</th>
                <th>TINDAKAN</th>
              </tr>
            </thead>
            <tbody>
              {rules.data.map((r: any) => (
                <tr key={r.id}>
                  <td>
                    {catalog.tests.find((t: any) => t.id === r.testId)?.name}
                    <small>
                      {r.parameterKey} · {r.method}
                    </small>
                  </td>
                  <td>
                    {r.low !== null ? "Di bawah " + r.low : ""}{" "}
                    {r.high !== null ? "Di atas " + r.high : ""} {r.unit}
                  </td>
                  <td>{r.context}</td>
                  <td>
                    {r.active
                      ? "Disetujui dan aktif"
                      : r.approvedAt
                        ? "Nonaktif"
                        : "Belum disetujui"}
                  </td>
                  <td>
                    {r.active && (
                      <button
                        disabled={busy}
                        onClick={() =>
                          act(
                            () =>
                              send(
                                "/catalog/critical-rules/" + r.id + "/disable",
                                {},
                              ),
                            "Aturan dinonaktifkan",
                          )
                            .then(rules.reload)
                            .catch(() => {})
                        }
                      >
                        Nonaktifkan
                      </button>
                    )}
                    {!r.active && (
                      <button
                        onClick={() => {
                          if (
                            confirm(
                              "Setujui ambang yang telah ditinjau penanggung jawab?",
                            )
                          )
                            act(
                              () =>
                                send(
                                  "/catalog/critical-rules/" +
                                    r.id +
                                    "/approve",
                                  {},
                                ),
                              "Aturan disetujui",
                            )
                              .then(rules.reload)
                              .catch(() => {});
                        }}
                      >
                        Setujui
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {show && (
        <Modal title="Konfigurasi aturan kritis" close={() => setShow(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              act(
                () =>
                  send("/catalog/critical-rules", {
                    testId,
                    parameterKey: parameter,
                    unit: p.unit,
                    method: p.method,
                    context: f.get("context"),
                    ...(f.get("low") !== ""
                      ? { low: Number(f.get("low")) }
                      : {}),
                    ...(f.get("high") !== ""
                      ? { high: Number(f.get("high")) }
                      : {}),
                  }),
                "Aturan tersimpan dan menunggu persetujuan",
              )
                .then(() => {
                  setShow(false);
                  rules.reload();
                })
                .catch(() => {});
            }}
          >
            <Field label="Tes">
              <select
                required
                value={testId}
                onChange={(e) => {
                  setTest(e.target.value);
                  setParameter("");
                }}
              >
                <option value="">Pilih tes</option>
                {catalog.tests.map((t: any) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Parameter angka">
              <select
                required
                value={parameter}
                onChange={(e) => setParameter(e.target.value)}
              >
                <option value="">Pilih parameter</option>
                {t?.parameters
                  .filter((p: any) => p.type === "number")
                  .map((p: any) => (
                    <option key={p.key} value={p.key}>
                      {p.name} · {p.unit} · {p.method}
                    </option>
                  ))}
              </select>
            </Field>
            <div className="form-grid">
              <Field label="Ambang bawah">
                <input type="number" step="any" name="low" />
              </Field>
              <Field label="Ambang atas">
                <input type="number" step="any" name="high" />
              </Field>
            </div>
            <Field label="Konteks penggunaan">
              <input required name="context" maxLength={200} />
            </Field>
            <label className="checkbox">
              <input type="checkbox" required />
              Konfigurasi telah ditinjau oleh penanggung jawab.
            </label>
            <div className="form-footer">
              <button className="primary" disabled={busy || !p}>
                Simpan untuk Persetujuan
              </button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
}
