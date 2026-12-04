import { useState } from "react";
import { AlertTriangle, Check, Plus, Save, Trash2 } from "lucide-react";
import { send } from "./api";
import {
  ErrorState,
  Field,
  fmt,
  Modal,
  states,
  useApp,
  useUnsaved,
} from "./ui";
export function ResultEditor({
  result: t,
  record,
  readonly,
  catalog,
  reload,
}: {
  result: any;
  record: any;
  readonly: boolean;
  catalog: any;
  reload: () => void;
}) {
  const { act, busy } = useApp();
  const [values, setValues] = useState<any[]>(structuredClone(t.values));
  const [source, setSource] = useState(t.source);
  const [performer, setPerformer] = useState(t.performerId);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  useUnsaved(dirty);
  const change = (i: number, patch: any) => {
    setValues((v) => v.map((x, n) => (n === i ? { ...x, ...patch } : x)));
    setDirty(true);
  };
  const changeState = (i: number, state: string) => {
    setValues((v) =>
      v.map((x, n) => (n === i ? { key: x.key, state, abnormal: false } : x)),
    );
    setDirty(true);
  };
  const count = values.filter((v) => v.state === "available").length;
  return (
    <section className="surface result-section">
      <div className="section-heading">
        <div>
          <div className="eyebrow">
            {t.snapshot.categoryName} · {t.snapshot.code}
          </div>
          <h2>{t.snapshot.name}</h2>
        </div>
        <span className="badge neutral">
          {count} / {values.length} hasil tersedia
        </span>
      </div>
      <form
        data-dirty={dirty}
        onChange={() => setDirty(true)}
        onSubmit={(e) => {
          e.preventDefault();
          setError("");
          const f = new FormData(e.currentTarget);
          for (const v of values) {
            const p = t.snapshot.parameters.find((p: any) => p.key === v.key);
            if (
              v.state === "available" &&
              ((p.type === "number" &&
                (v.number === undefined || !Number.isFinite(v.number))) ||
                (p.type === "serial" && !v.serial?.length) ||
                (p.type === "microbiology" && !v.microbiology?.length))
            ) {
              setError("Lengkapi nilai untuk " + p.name);
              return;
            }
          }
          const payload: any = {
            revision: record.revision,
            values,
            source,
            performerId:
              source === "internal" ? record.organizationId : performer,
          };
          if (source === "external") {
            payload.externalReportNumber = f.get("externalReportNumber");
            payload.externalReportedAt = new Date(
              String(f.get("externalReportedAt")),
            ).toISOString();
            payload.responsible = f.get("responsible");
          }
          if (f.get("criticalContext"))
            payload.criticalContext = f.get("criticalContext");
          act(
            () =>
              send(
                "/records/" + record.id + "/results/" + t.id,
                payload,
                "PATCH",
              ),
            "Hasil tersimpan",
          )
            .then(() => {
              setDirty(false);
              reload();
            })
            .catch((e: any) => setError(e.message));
        }}
      >
        {readonly ? (
          <div className="provenance">
            <strong>
              {t.source === "external"
                ? "Disalin dari laporan mitra"
                : "Pemeriksaan internal"}
            </strong>
            <span>Fasilitas pelaksana: {t.performer.name}</span>
            {t.source === "external" && (
              <>
                <span>
                  {t.externalReportNumber} · {fmt(t.externalReportedAt)} ·{" "}
                  {t.responsible}
                </span>
                <small>
                  Verifikasi internal mengesahkan pencatatan, tanpa pengesahan
                  klinis ulang laporan mitra.
                </small>
              </>
            )}
          </div>
        ) : (
          <>
            <div className="form-grid result-provenance">
              <Field label="Sumber hasil">
                <select
                  value={source}
                  onChange={(e) => {
                    setSource(e.target.value);
                    setPerformer("");
                  }}
                >
                  <option value="internal">Hasil pemeriksaan internal</option>
                  <option value="external">Disalin dari laporan mitra</option>
                </select>
              </Field>
              {source === "external" && (
                <Field label="Fasilitas pelaksana">
                  <select
                    required
                    value={performer}
                    onChange={(e) => setPerformer(e.target.value)}
                  >
                    <option value="">Pilih fasilitas mitra</option>
                    {catalog.organizations
                      .filter((o: any) => o.id !== record.organizationId)
                      .map((o: any) => (
                        <option key={o.id} value={o.id}>
                          {o.name}
                        </option>
                      ))}
                  </select>
                </Field>
              )}
            </div>
            {source === "external" && (
              <div className="form-grid">
                <Field label="Nomor laporan eksternal">
                  <input
                    name="externalReportNumber"
                    required
                    defaultValue={t.externalReportNumber ?? ""}
                    maxLength={200}
                  />
                </Field>
                <Field label="Tanggal laporan eksternal">
                  <input
                    name="externalReportedAt"
                    type="datetime-local"
                    required
                    defaultValue={
                      t.externalReportedAt
                        ? new Date(
                            new Date(t.externalReportedAt).getTime() -
                              new Date().getTimezoneOffset() * 60000,
                          )
                            .toISOString()
                            .slice(0, 16)
                        : ""
                    }
                  />
                </Field>
                <Field label="Penanggung jawab mitra">
                  <input
                    name="responsible"
                    required
                    defaultValue={t.responsible ?? ""}
                    maxLength={200}
                  />
                </Field>
              </div>
            )}
          </>
        )}
        <div className="result-parameters">
          {values.map((v, i) => {
            const p = t.snapshot.parameters.find((p: any) => p.key === v.key);
            return (
              <div
                className={
                  "parameter " +
                  (["narrative", "microbiology", "serial"].includes(p.type)
                    ? "wide"
                    : "")
                }
                key={v.key}
              >
                <div className="parameter-heading">
                  <strong>{p.name}</strong>
                  <span>{p.unit || "Tanpa satuan"}</span>
                </div>
                <div className="parameter-value">
                  {readonly ? (
                    <div className="readonly-value">
                      <ValueDisplay value={v} />
                    </div>
                  ) : (
                    <>
                      <select
                        aria-label={"Status " + p.name}
                        value={v.state}
                        onChange={(e) => changeState(i, e.target.value)}
                      >
                        {Object.entries(states).map(([k, l]) => (
                          <option value={k} key={k}>
                            {l}
                          </option>
                        ))}
                      </select>
                      {v.state === "available" &&
                        (p.type === "number" ? (
                          <div className="numeric-input">
                            <select
                              aria-label={"Pembanding " + p.name}
                              value={v.comparator ?? "="}
                              onChange={(e) =>
                                change(i, { comparator: e.target.value })
                              }
                            >
                              {["=", "<", ">", "<=", ">="].map((x) => (
                                <option key={x}>{x}</option>
                              ))}
                            </select>
                            <input
                              aria-label={"Nilai " + p.name}
                              type="number"
                              step="any"
                              value={v.number ?? ""}
                              required
                              onChange={(e) =>
                                change(i, {
                                  number:
                                    e.target.value === ""
                                      ? undefined
                                      : Number(e.target.value),
                                })
                              }
                            />
                          </div>
                        ) : p.type === "microbiology" ? (
                          <MicroTable
                            rows={v.microbiology ?? []}
                            change={(rows) => change(i, { microbiology: rows })}
                          />
                        ) : p.type === "serial" ? (
                          <SerialTable
                            rows={v.serial ?? []}
                            change={(rows) => change(i, { serial: rows })}
                          />
                        ) : p.type === "narrative" ? (
                          <textarea
                            aria-label={"Nilai " + p.name}
                            rows={3}
                            maxLength={20000}
                            required
                            value={v.text ?? ""}
                            onChange={(e) =>
                              change(i, { text: e.target.value })
                            }
                          />
                        ) : p.type === "qualitative" && p.choices?.length ? (
                          <select
                            aria-label={"Nilai " + p.name}
                            required
                            value={v.text ?? ""}
                            onChange={(e) =>
                              change(i, { text: e.target.value })
                            }
                          >
                            <option value="">Pilih hasil</option>
                            {p.choices.map((x: string) => (
                              <option key={x}>{x}</option>
                            ))}
                          </select>
                        ) : (
                          <input
                            aria-label={"Nilai " + p.name}
                            required
                            maxLength={20000}
                            value={v.text ?? ""}
                            onChange={(e) =>
                              change(i, { text: e.target.value })
                            }
                          />
                        ))}
                      {v.state === "available" && (
                        <label className="checkbox abnormal">
                          <input
                            type="checkbox"
                            checked={v.abnormal ?? false}
                            onChange={(e) =>
                              change(i, { abnormal: e.target.checked })
                            }
                          />
                          Tandai abnormal
                        </label>
                      )}
                    </>
                  )}
                  {readonly && v.abnormal && (
                    <span className="badge warning-badge">Abnormal</span>
                  )}
                </div>
                <div className="reference">
                  <span>
                    Rujukan:{" "}
                    {p.reference.kind === "numeric"
                      ? (p.reference.low ?? "") +
                        " – " +
                        (p.reference.high ?? "")
                      : (p.reference.text ??
                        "Belum dikonfigurasi / tidak berlaku")}
                  </span>
                  <small>
                    Metode:{" "}
                    {p.method || t.snapshot.method || "Belum dikonfigurasi"}
                  </small>
                </div>
              </div>
            );
          })}
        </div>
        {error && <ErrorState message={error} />}{" "}
        {!readonly && (
          <div className="result-footer">
            <Field
              label="Konteks aturan kritis (jika berlaku)"
              hint="Harus sesuai persis dengan konteks aturan yang disetujui."
            >
              <input name="criticalContext" maxLength={200} />
            </Field>
            <button className="primary" disabled={busy || !dirty}>
              <Save size={16} />
              {busy ? "Menyimpan…" : "Simpan Hasil"}
            </button>
          </div>
        )}
      </form>
      {t.notifications?.map((n: any) => (
        <CriticalNotification
          key={n.id}
          notification={n}
          record={record}
          reload={reload}
        />
      ))}
    </section>
  );
}
function ValueDisplay({ value: v }: { value: any }) {
  if (v.state !== "available")
    return <span className="muted">{states[v.state]}</span>;
  if (v.number !== undefined)
    return (
      <strong>
        {v.comparator === "=" ? "" : (v.comparator ?? "")}
        {v.number}
      </strong>
    );
  if (v.text !== undefined) return <p className="preserve">{v.text}</p>;
  if (v.serial)
    return (
      <div>
        {v.serial.map((x: any, i: number) => (
          <p key={i}>
            {fmt(x.time)} · {x.comparator === "=" ? "" : x.comparator}
            {x.value}
          </p>
        ))}
      </div>
    );
  if (v.microbiology)
    return (
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Organisme</th>
              <th>Antimikroba</th>
              <th>MIC / Diameter</th>
              <th>Interpretasi</th>
              <th>Standar</th>
            </tr>
          </thead>
          <tbody>
            {v.microbiology.map((r: any, i: number) => (
              <tr key={i}>
                <td>{r.organism}</td>
                <td>{r.antimicrobial}</td>
                <td>
                  {r.mic ?? r.diameter ?? "—"} {r.unit}
                </td>
                <td>{r.interpretation}</td>
                <td>
                  {r.standard} {r.standardVersion}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  return null;
}
function MicroTable({
  rows,
  change,
}: {
  rows: any[];
  change: (rows: any[]) => void;
}) {
  const fields = [
    ["organism", "Organisme"],
    ["antimicrobial", "Antimikroba"],
    ["mic", "MIC"],
    ["diameter", "Diameter"],
    ["unit", "Satuan"],
    ["interpretation", "Interpretasi"],
    ["standard", "Standar"],
    ["standardVersion", "Versi standar"],
  ];
  return (
    <div className="structured-rows">
      {rows.map((r, i) => (
        <div key={i} className="structured-row">
          <div className="form-grid">
            {fields.map(([k, l]) => (
              <Field key={k} label={l}>
                <input
                  type={["mic", "diameter"].includes(k) ? "number" : "text"}
                  step="any"
                  required={!["mic", "diameter", "unit"].includes(k)}
                  value={r[k] ?? ""}
                  onChange={(e) =>
                    change(
                      rows.map((row, n) =>
                        n === i
                          ? {
                              ...row,
                              [k]: ["mic", "diameter"].includes(k)
                                ? e.target.value === ""
                                  ? undefined
                                  : Number(e.target.value)
                                : e.target.value,
                            }
                          : row,
                      ),
                    )
                  }
                />
              </Field>
            ))}
          </div>
          <button
            type="button"
            onClick={() => change(rows.filter((_, n) => n !== i))}
          >
            <Trash2 size={14} />
            Hapus baris
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={() =>
          change([
            ...rows,
            {
              organism: "",
              antimicrobial: "",
              unit: "",
              interpretation: "",
              standard: "",
              standardVersion: "",
            },
          ])
        }
      >
        <Plus size={14} />
        Tambah organisme / antimikroba
      </button>
      <small className="muted">
        Interpretasi dicatat dari standar yang digunakan; tidak dihitung
        otomatis.
      </small>
    </div>
  );
}
function SerialTable({
  rows,
  change,
}: {
  rows: any[];
  change: (rows: any[]) => void;
}) {
  return (
    <div className="structured-rows">
      {rows.map((r, i) => (
        <div className="serial-row" key={i}>
          <Field label="Waktu pengukuran">
            <input
              type="datetime-local"
              required
              value={
                r.time
                  ? new Date(
                      new Date(r.time).getTime() -
                        new Date().getTimezoneOffset() * 60000,
                    )
                      .toISOString()
                      .slice(0, 16)
                  : ""
              }
              onChange={(e) =>
                change(
                  rows.map((row, n) =>
                    n === i
                      ? {
                          ...row,
                          time: e.target.value
                            ? new Date(e.target.value).toISOString()
                            : "",
                        }
                      : row,
                  ),
                )
              }
            />
          </Field>
          <Field label="Pembanding">
            <select
              value={r.comparator ?? "="}
              onChange={(e) =>
                change(
                  rows.map((row, n) =>
                    n === i ? { ...row, comparator: e.target.value } : row,
                  ),
                )
              }
            >
              {["=", "<", ">"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </Field>
          <Field label="Nilai">
            <input
              type="number"
              step="any"
              required
              value={r.value ?? ""}
              onChange={(e) =>
                change(
                  rows.map((row, n) =>
                    n === i
                      ? {
                          ...row,
                          value:
                            e.target.value === ""
                              ? undefined
                              : Number(e.target.value),
                        }
                      : row,
                  ),
                )
              }
            />
          </Field>
          <button
            type="button"
            aria-label="Hapus pengukuran"
            onClick={() => change(rows.filter((_, n) => n !== i))}
          >
            <Trash2 size={15} />
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={() =>
          change([...rows, { time: "", value: undefined, comparator: "=" }])
        }
      >
        <Plus size={14} />
        Tambah waktu pengukuran
      </button>
    </div>
  );
}
function CriticalNotification({
  notification: n,
  record,
  reload,
}: {
  notification: any;
  record: any;
  reload: () => void;
}) {
  const { allowed, act, busy } = useApp();
  const [open, setOpen] = useState(false);
  return (
    <div className="critical-notification">
      <AlertTriangle size={20} />
      <div>
        <strong>Hasil kritis · {n.parameterKey}</strong>
        <p>
          {n.acknowledgedAt
            ? "Dikonfirmasi oleh " +
              n.recipient +
              " · " +
              n.communicationMethod +
              " · " +
              fmt(n.notifiedAt)
            : "Pemberitahuan dan konfirmasi belum dicatat."}
        </p>
      </div>
      {!n.acknowledgedAt &&
        !record.finalizedAt &&
        record.status !== "cancelled" &&
        allowed("result.write") && (
          <button onClick={() => setOpen(true)}>Catat Pemberitahuan</button>
        )}
      {open && (
        <Modal title="Pemberitahuan hasil kritis" close={() => setOpen(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              act(
                () =>
                  send("/records/" + record.id + "/critical/" + n.id, {
                    revision: record.revision,
                    recipient: f.get("recipient"),
                    communicationMethod: f.get("communicationMethod"),
                    notifiedAt: new Date(
                      String(f.get("notifiedAt")),
                    ).toISOString(),
                    confirmation: f.get("confirmation"),
                  }),
                "Pemberitahuan hasil kritis tercatat",
              )
                .then(() => {
                  setOpen(false);
                  reload();
                })
                .catch(() => {});
            }}
          >
            <Field label="Penerima">
              <input name="recipient" required maxLength={200} />
            </Field>
            <Field label="Metode komunikasi">
              <input name="communicationMethod" required maxLength={200} />
            </Field>
            <Field label="Waktu pemberitahuan">
              <input name="notifiedAt" type="datetime-local" required />
            </Field>
            <Field label="Konfirmasi penerima">
              <textarea name="confirmation" required maxLength={200} />
            </Field>
            <div className="form-footer">
              <button className="primary" disabled={busy}>
                <Check size={16} />
                Simpan Konfirmasi
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
