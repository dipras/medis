import { useState, useEffect, useRef } from "react";
import {
  ArrowLeft,
  Check,
  Download,
  FilePlus2,
  Pencil,
  Plus,
  Send,
  ShieldCheck,
  Printer,
} from "lucide-react";
import { api, download, send } from "./api";
import {
  Badge,
  Empty,
  ErrorState,
  Field,
  fmt,
  Loading,
  Modal,
  PatientIdentity,
  useApp,
  useData,
  useUnsaved,
} from "./ui";
import { ResultEditor } from "./ResultEditor";
import { SpecimenLabelDialog } from "./SpecimenTools";
import { AssignmentDialog } from "./Assignments";
import { DoctorAssignment } from "./DoctorAssignment";
import { AiAssistant } from "./AiAssistant";
export function RecordDetail({
  recordId,
  section,
}: {
  recordId: string;
  section?: string;
}) {
  const { allowed, session, back, act, busy } = useApp();
  const medical = allowed("medical.read");
  const state = useData("/records/" + recordId + (medical ? "" : "/metadata"));
  const catalog = useData("/catalog");
  const [version, setVersion] = useState<number | null>(null);
  const [dialog, setDialog] = useState("");
  const [editingSpecimen, setEditingSpecimen] = useState<any>(null);
  const [preview, setPreview] = useState<any>(null);
  const [labelSpecimen, setLabelSpecimen] = useState<string | null>(null);
  const live = state.data;
  const chosen =
    version ?? (live?.finalizedAt ? live.reports?.[0]?.version : null);
  const report = useData(
    chosen ? "/records/" + recordId + "/reports/" + chosen : null,
  );
  const scrolled = useRef(false);
  useEffect(() => {
    if (
      section &&
      !scrolled.current &&
      !state.loading &&
      !report.loading &&
      !catalog.loading
    ) {
      scrolled.current = true;
      document
        .getElementById("record-" + section)
        ?.scrollIntoView({ block: "start" });
    }
  }, [section, state.loading, report.loading, catalog.loading]);
  if ((state.loading && !state.data) || (catalog.loading && !catalog.data))
    return <Loading />;
  if (state.error)
    return <ErrorState message={state.error} retry={state.reload} />;
  if (catalog.error)
    return <ErrorState message={catalog.error} retry={catalog.reload} />;
  if (chosen && !report.data && report.loading) return <Loading />;
  if (chosen && report.error)
    return <ErrorState message={report.error} retry={report.reload} />;
  const r = chosen ? report.data.snapshot : live;
  const writable =
    medical &&
    !chosen &&
    live.status === "draft" &&
    !live.finalizedAt &&
    allowed("result.enter");
  const noteWritable =
    medical &&
    !chosen &&
    !live.finalizedAt &&
    allowed("result.write") &&
    ["draft", "pending_review"].includes(live.status);
  const reload = () => {
    state.reload();
    report.reload();
  };
  const action = async (name: string, reason?: string) => {
    if (document.querySelector('[data-dirty="true"]')) {
      throw new Error("Simpan perubahan hasil sebelum mengganti status.");
    }
    await send("/records/" + recordId + "/actions/" + name, {
      revision: live.revision,
      ...(reason ? { reason } : {}),
    });
    setVersion(null);
    reload();
  };
  return (
    <>
      <button className="text-button back" onClick={back}>
        <ArrowLeft size={16} />
        Daftar pemeriksaan
      </button>
      <div className="detail-header">
        <div>
          <div className="eyebrow">CATATAN PEMERIKSAAN</div>
          <h2 className="mono">{live.number}</h2>
          <p className="muted">
            Petugas input: {live.assignedTo?.name ?? "Belum ditentukan"}
          </p>
          {medical && (
            <p className="muted">
              Petugas penilai: {r.reviewer?.name ?? "Belum ditentukan"}
            </p>
          )}
        </div>
        <Badge status={live.status} />
        <div className="button-row">
          {writable && (
            <button onClick={() => setDialog("doctor")}>
              Pilih / Ganti Penilai
            </button>
          )}
          {allowed("record.assign") && live.status === "draft" && (
            <button onClick={() => setDialog("assignment")}>
              Ganti Petugas Input
            </button>
          )}
          {medical && (
            <button
              onClick={() =>
                act(() =>
                  download(
                    "/records/" +
                      recordId +
                      "/pdf" +
                      (chosen ? "?version=" + chosen : ""),
                    "laporan-" + live.number + ".pdf",
                  ),
                ).catch(() => {})
              }
            >
              <Download size={16} />
              {chosen ? "PDF Versi " + chosen : "PDF Draf"}
            </button>
          )}
          {writable && (
            <button
              className="primary"
              disabled={busy}
              onClick={() =>
                act(
                  () => action("submit"),
                  "Hasil dikirim untuk ditinjau",
                ).catch(() => {})
              }
            >
              <Send size={16} />
              Kirim untuk Verifikasi
            </button>
          )}
          {allowed("verify") && live.status === "pending_review" && (
            <>
              <button
                disabled={live.scoped}
                onClick={() => setDialog("return")}
              >
                Kembalikan ke Draf
              </button>
              <button
                className="primary"
                disabled={busy}
                onClick={() => setDialog("finalize")}
              >
                <ShieldCheck size={16} />
                Finalisasi
              </button>
            </>
          )}
          {allowed("verify") && !live.scoped && live.finalizedAt && (
            <button onClick={() => setDialog("amend")}>
              <Pencil size={16} />
              Buat Revisi
            </button>
          )}
          {allowed("verify") &&
            !live.scoped &&
            !live.finalizedAt &&
            live.status !== "cancelled" && (
              <button
                className="danger-button"
                onClick={() => setDialog("cancel")}
              >
                Batalkan
              </button>
            )}
        </div>
      </div>
      <div className="sticky-identity">
        <PatientIdentity patient={r.patient} />
      </div>
      {medical && (
        <div className="record-section-picker">
          <Field label="Ke bagian pemeriksaan">
            <select
              defaultValue=""
              onChange={(event) => {
                const target = document.getElementById(
                  "record-" + event.target.value,
                );
                if (target) {
                  target.scrollIntoView({ block: "start" });
                  target.setAttribute("tabindex", "-1");
                  target.focus({ preventScroll: true });
                }
                event.target.value = "";
              }}
            >
              <option value="" disabled>
                Pilih bagian…
              </option>
              <option value="referral">Identitas dan rujukan</option>
              <option value="results">Hasil pemeriksaan</option>
              <option value="specimens">Spesimen</option>
              {noteWritable && <option value="ai">Asisten AI lokal</option>}
              <option value="notes">Interpretasi dan rekomendasi</option>
              <option value="documents">Dokumen dan lampiran</option>
            </select>
          </Field>
          <p>Lengkapi hasil, tinjau interpretasi, lalu ajukan verifikasi.</p>
        </div>
      )}
      {chosen && report.loading ? (
        <Loading />
      ) : report.error ? (
        <ErrorState message={report.error} retry={report.reload} />
      ) : (
        <>
          <section id="record-referral" className="surface record-metadata">
            <div className="metadata-grid">
              <div>
                <small>WAKTU PEMERIKSAAN</small>
                <strong>{fmt(r.examinedAt)}</strong>
              </div>
              <div>
                <small>ASAL RUJUKAN</small>
                <strong>
                  {r.referral.type === "self"
                    ? "Datang sendiri"
                    : (r.referral.senderOrganization?.name ??
                      catalog.data.organizations.find(
                        (o: any) => o.id === r.referral.senderOrganizationId,
                      )?.name ??
                      "Internal")}
                </strong>
                <span>{r.referral.unit ?? "Tidak ada poli pengirim"}</span>
              </div>
              <div>
                <small>FASILITAS PENCATAT</small>
                <strong>
                  {r.organization?.name ??
                    catalog.data.organizations.find(
                      (o: any) => o.id === session.user.organizationId,
                    )?.name}
                </strong>
              </div>
              <div>
                <small>WAKTU INPUT</small>
                <strong>{fmt(r.createdAt ?? r.examinedAt)}</strong>
              </div>
            </div>
            {r.referral.reason && (
              <p>
                <strong>Alasan pemeriksaan: </strong>
                {r.referral.reason}
              </p>
            )}
            {r.referral.complaint && (
              <p>
                <strong>Keluhan: </strong>
                {r.referral.complaint}
              </p>
            )}
            {r.referral.diagnosis && (
              <p>
                <strong>Diagnosis rujukan: </strong>
                {r.referral.diagnosis}
              </p>
            )}
            {r.clinicalInfo && (
              <p>
                <strong>Informasi klinis: </strong>
                {r.clinicalInfo}
              </p>
            )}
            {r.referral.letterNumber && (
              <p>
                <strong>Surat rujukan: </strong>
                {r.referral.letterNumber} · {r.referral.letterDate}
              </p>
            )}
            {allowed("record.create") &&
              live.status === "draft" &&
              !live.finalizedAt && (
                <button onClick={() => setDialog("referral")}>
                  <Pencil size={15} />
                  Ubah Rujukan
                </button>
              )}
          </section>
          {medical && (
            <>
              <div id="record-results" className="section-heading outside">
                <div>
                  <h2>Hasil pemeriksaan</h2>
                  <p>
                    {writable
                      ? "Catat hasil dan status untuk setiap parameter."
                      : "Hasil hanya baca pada status ini."}
                  </p>
                </div>
                {live.reports?.length > 0 && (
                  <select
                    aria-label="Versi laporan"
                    value={chosen ?? ""}
                    onChange={(e) =>
                      setVersion(e.target.value ? Number(e.target.value) : null)
                    }
                  >
                    {!live.finalizedAt && (
                      <option value="">Draf revisi saat ini</option>
                    )}
                    {live.reports.map((v: any) => (
                      <option value={v.version} key={v.id}>
                        Versi {v.version} · {fmt(v.finalizedAt)}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              {r.scoped && (
                <p className="warning">
                  Hanya tes, catatan, dan lampiran dalam lingkup kategori Anda
                  ditampilkan.
                </p>
              )}
              {r.results?.map((t: any) => (
                <div key={t.id}>
                  <ResultEditor
                    key={t.id + "-" + t.updatedAt + "-" + (chosen ?? "draft")}
                    result={t}
                    record={chosen ? r : live}
                    readonly={!writable}
                    catalog={catalog.data}
                    reload={reload}
                  />
                  <ResultReview
                    result={t}
                    record={live}
                    readonly={!!chosen}
                    reload={reload}
                  />
                </div>
              ))}
              <section id="record-specimens" className="surface">
                <div className="section-heading">
                  <div>
                    <h2>Spesimen</h2>
                    <p>
                      Pengambilan dan penerimaan disimpan terpisah dari waktu
                      pemeriksaan.
                    </p>
                  </div>
                  {writable &&
                    r.results.some(
                      (t: any) => t.snapshot.allowedSpecimens.length,
                    ) && (
                      <button
                        onClick={() => {
                          setEditingSpecimen(null);
                          setDialog("specimen");
                        }}
                      >
                        <Plus size={16} />
                        Tambah Spesimen
                      </button>
                    )}
                </div>
                {!r.specimens?.length ? (
                  <Empty>
                    Belum ada spesimen. Radiologi tidak memerlukan spesimen.
                  </Empty>
                ) : (
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>LABEL / JENIS</th>
                          <th>PENGAMBILAN</th>
                          <th>PENERIMAAN</th>
                          <th>PETUGAS / KONDISI</th>
                          <th>STATUS</th>
                          <th>AKSI</th>
                        </tr>
                      </thead>
                      <tbody>
                        {r.specimens.map((s: any) => (
                          <tr key={s.id}>
                            <td>
                              <strong>{s.label}</strong>
                              {s.barcode && (
                                <small className="mono">{s.barcode}</small>
                              )}
                              <small>
                                {s.type} · {s.site ?? "—"}
                              </small>
                            </td>
                            <td>{fmt(s.collectedAt)}</td>
                            <td>
                              {s.receivedAt
                                ? fmt(s.receivedAt)
                                : "Belum diterima"}
                            </td>
                            <td>
                              {s.collector}
                              <small>{s.condition}</small>
                            </td>
                            <td>
                              {s.rejected
                                ? "Ditolak: " + s.rejectionReason
                                : s.receivedAt
                                  ? "Diterima"
                                  : "Belum diterima"}
                            </td>
                            <td>
                              <button
                                disabled={busy}
                                onClick={() => setLabelSpecimen(s.id)}
                              >
                                <Printer size={15} />
                                Cetak label
                              </button>
                              {writable && (
                                <button
                                  onClick={() => {
                                    setEditingSpecimen(s);
                                    setDialog("specimen");
                                  }}
                                >
                                  Ubah spesimen
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
              {noteWritable && (
                <AiAssistant
                  key={live.revision}
                  recordId={recordId}
                  revision={live.revision}
                  done={reload}
                />
              )}
              <section id="record-notes" className="surface">
                <div className="section-heading">
                  <div>
                    <h2>Interpretasi, diagnosis & rekomendasi</h2>
                    <p>
                      Catatan penilaian, diagnosis setelah pemeriksaan, dan
                      rekomendasi tindakan dari petugas penilai.
                    </p>
                  </div>
                  {noteWritable && (
                    <button onClick={() => setDialog("note")}>
                      <Plus size={16} />
                      Tambah Catatan
                    </button>
                  )}
                </div>
                {!r.interpretations?.length ? (
                  <Empty>
                    Belum ada interpretasi, diagnosis atau rekomendasi tindakan.
                  </Empty>
                ) : (
                  r.interpretations.map((n: any) => (
                    <div className="clinical-note" key={n.id}>
                      <span className="badge neutral">
                        {n.kind === "diagnosis"
                          ? "Diagnosis"
                          : n.kind === "recommendation"
                            ? "Rekomendasi tindakan"
                            : "Interpretasi"}
                      </span>
                      <p>{n.text}</p>
                      <small>
                        {n.authorName} · {n.profession} · {n.source} ·{" "}
                        {fmt(n.writtenAt)}
                      </small>
                    </div>
                  ))
                )}
              </section>
              <section id="record-documents" className="surface">
                <div className="section-heading">
                  <div>
                    <h2>Dokumen & lampiran</h2>
                    <p>Laporan asli mitra dan berkas pendukung.</p>
                  </div>
                  {writable && (
                    <button onClick={() => setDialog("attachment")}>
                      <FilePlus2 size={16} />
                      Unggah Dokumen
                    </button>
                  )}
                </div>
                {!r.attachments?.length ? (
                  <Empty>Belum ada lampiran.</Empty>
                ) : (
                  <div className="attachment-list">
                    {r.attachments.map((f: any) => (
                      <div key={f.id}>
                        <FilePlus2 size={20} />
                        <div>
                          <strong>{f.originalName}</strong>
                          <small>
                            {f.purpose === "external_original"
                              ? "Laporan asli mitra"
                              : f.purpose === "referral"
                                ? "Surat rujukan"
                                : "Dokumen pendukung"}{" "}
                            · {(f.size / 1024).toFixed(1)} KB
                          </small>
                        </div>
                        {f.mime.startsWith("image/") && (
                          <button onClick={() => setPreview(f)}>
                            Pratinjau
                          </button>
                        )}
                        <button
                          onClick={() =>
                            act(() =>
                              download(
                                "/records/" + recordId + "/attachments/" + f.id,
                                f.originalName,
                              ),
                            ).catch(() => {})
                          }
                        >
                          <Download size={15} />
                          Unduh
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
              {live.reports?.length > 0 && (
                <section className="surface">
                  <div className="section-heading">
                    <h2>Jejak versi laporan</h2>
                  </div>
                  {live.reports.map((v: any) => (
                    <div className="version-row" key={v.id}>
                      <span className="badge neutral">Versi {v.version}</span>
                      <div>
                        <strong>{v.authorName}</strong>
                        <small>
                          {fmt(v.finalizedAt)}
                          {v.reason ? " · " + v.reason : ""}
                        </small>
                      </div>
                      <button onClick={() => setVersion(v.version)}>
                        Lihat Versi
                      </button>
                    </div>
                  ))}
                  <p className="muted">
                    Pengesahan akun internal bukan tanda tangan elektronik
                    tersertifikasi.
                  </p>
                </section>
              )}
            </>
          )}
        </>
      )}
      {!medical && live.status === "draft" && (
        <section className="surface">
          <div className="section-heading">
            <div>
              <h2>Surat rujukan</h2>
              <p>Dokumen rujukan tersedia bagi petugas pendaftaran.</p>
            </div>
            <button onClick={() => setDialog("attachment")}>
              Unggah Surat Rujukan
            </button>
          </div>
          {live.attachments?.map((f: any) => (
            <div className="version-row" key={f.id}>
              <strong>{f.originalName}</strong>
              <button
                onClick={() =>
                  act(() =>
                    download(
                      "/records/" + recordId + "/attachments/" + f.id,
                      f.originalName,
                    ),
                  ).catch(() => {})
                }
              >
                Unduh Surat
              </button>
            </div>
          ))}
        </section>
      )}
      {dialog === "assignment" && (
        <AssignmentDialog
          record={live}
          close={() => setDialog("")}
          done={() => {
            setDialog("");
            reload();
          }}
        />
      )}
      {dialog === "doctor" && (
        <DoctorAssignment
          record={live}
          close={() => setDialog("")}
          done={() => {
            setDialog("");
            reload();
          }}
        />
      )}
      {preview && (
        <ImagePreview
          recordId={recordId}
          file={preview}
          close={() => setPreview(null)}
        />
      )}
      {labelSpecimen && (
        <SpecimenLabelDialog
          recordId={recordId}
          specimenId={labelSpecimen}
          version={chosen}
          close={() => setLabelSpecimen(null)}
        />
      )}
      {dialog && !["assignment", "doctor"].includes(dialog) && (
        <Modal
          title={
            (
              {
                specimen: "Tambah spesimen",
                note: "Catatan klinis",
                attachment: "Unggah dokumen",
                referral: "Ubah rujukan",
                amend: "Buat revisi laporan",
                return: "Kembalikan hasil",
                finalize: "Finalisasi laporan",
                cancel: "Batalkan pemeriksaan",
              } as any
            )[dialog]
          }
          close={() => {
            if (
              document.querySelector('.modal [data-dirty="true"]') &&
              !confirm("Perubahan belum disimpan. Tutup?")
            )
              return;
            setDialog("");
          }}
        >
          {dialog === "specimen" ? (
            <SpecimenForm
              record={live}
              item={editingSpecimen}
              done={() => {
                setDialog("");
                reload();
              }}
            />
          ) : dialog === "note" ? (
            <NoteForm
              record={live}
              done={() => {
                setDialog("");
                reload();
              }}
            />
          ) : dialog === "attachment" ? (
            <AttachmentForm
              onlyReferral={!medical}
              record={live}
              done={() => {
                setDialog("");
                reload();
              }}
            />
          ) : dialog === "referral" ? (
            <ReferralForm
              record={live}
              catalog={catalog.data}
              done={() => {
                setDialog("");
                reload();
              }}
            />
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                act(
                  () => action(dialog, String(f.get("reason") ?? "")),
                  dialog === "finalize"
                    ? "Laporan difinalisasi"
                    : "Status pemeriksaan diperbarui",
                )
                  .then(() => setDialog(""))
                  .catch(() => {});
              }}
            >
              {dialog === "finalize" ? (
                <div className="warning">
                  <strong>Finalisasi versi laporan</strong>
                  <p>
                    Pastikan hasil, identitas, sumber laporan, dan pemberitahuan
                    hasil kritis telah ditinjau. Hasil belum tersedia tetap
                    dicetak dengan statusnya. Laporan final hanya dapat diubah
                    melalui revisi.
                  </p>
                  <label className="checkbox">
                    <input type="checkbox" required />
                    Saya menyetujui tes dalam kewenangan saya yang belum
                    ditandatangani, dan menerbitkan laporan setelah semua tes
                    memperoleh persetujuan.
                  </label>
                </div>
              ) : (
                <Field label="Alasan (wajib)">
                  <textarea name="reason" required maxLength={20000} />
                </Field>
              )}
              <div className="form-footer">
                <button className="primary" disabled={busy}>
                  <Check size={16} />
                  {dialog === "finalize"
                    ? "Sahkan Laporan"
                    : "Simpan Perubahan Status"}
                </button>
              </div>
            </form>
          )}
        </Modal>
      )}
    </>
  );
}
function localInputTime(value: string) {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}
function SpecimenForm({
  record,
  item,
  done,
}: {
  record: any;
  item?: any;
  done: () => void;
}) {
  const { act, busy } = useApp();
  const [type, setType] = useState(item?.type ?? "");
  const [results, setResults] = useState<string[]>(
    item
      ? record.results
          .filter((r: any) =>
            r.specimenLinks.some((l: any) => l.specimenId === item.id),
          )
          .map((r: any) => r.id)
      : [],
  );
  const [rejected, setRejected] = useState(item?.rejected ?? false);
  const [dirty, setDirty] = useState(false);
  useUnsaved(dirty);
  const eligible = record.results.filter(
    (t: any) => t.snapshot.allowedSpecimens.length,
  );
  const types = [
    ...new Set<string>(
      eligible.flatMap((t: any) => t.snapshot.allowedSpecimens),
    ),
  ];
  return (
    <form
      data-dirty={dirty}
      onChange={() => setDirty(true)}
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        act(
          () =>
            send(
              "/records/" +
                record.id +
                "/specimens" +
                (item ? "/" + item.id : ""),
              {
                revision: record.revision,
                label: f.get("label"),
                type,
                ...(f.get("site") ? { site: String(f.get("site")) } : {}),
                collectedAt: new Date(
                  String(f.get("collectedAt")),
                ).toISOString(),
                ...(f.get("receivedAt")
                  ? {
                      receivedAt: new Date(
                        String(f.get("receivedAt")),
                      ).toISOString(),
                    }
                  : {}),
                collector: f.get("collector"),
                condition: f.get("condition"),
                rejected,
                ...(rejected
                  ? { rejectionReason: f.get("rejectionReason") }
                  : {}),
                resultIds: results,
              },
              item ? "PATCH" : "POST",
            ),
          item ? "Spesimen diperbarui" : "Spesimen dicatat",
        )
          .then(() => {
            setDirty(false);
            done();
          })
          .catch(() => {});
      }}
    >
      <div className="form-grid">
        <Field label="Nomor / label spesimen">
          <input
            name="label"
            required
            maxLength={200}
            defaultValue={item?.label}
          />
        </Field>
        <Field label="Jenis spesimen">
          <select
            required
            value={type}
            onChange={(e) => {
              setType(e.target.value);
              setResults([]);
            }}
          >
            <option value="">Pilih jenis</option>
            {types.map((t) => (
              <option value={t} key={t}>
                {t}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Sumber / lokasi pengambilan">
          <input name="site" maxLength={200} defaultValue={item?.site} />
        </Field>
        <Field label="Petugas pengambilan">
          <input
            name="collector"
            required
            maxLength={200}
            defaultValue={item?.collector}
          />
        </Field>
        <Field label="Waktu pengambilan">
          <input
            name="collectedAt"
            type="datetime-local"
            required
            defaultValue={
              item?.collectedAt ? localInputTime(item.collectedAt) : undefined
            }
          />
        </Field>
        <Field label="Waktu penerimaan (opsional)">
          <input
            name="receivedAt"
            type="datetime-local"
            defaultValue={
              item?.receivedAt ? localInputTime(item.receivedAt) : undefined
            }
          />
        </Field>
      </div>
      <Field label="Kondisi sampel">
        <input
          name="condition"
          required
          maxLength={200}
          defaultValue={item?.condition}
        />
      </Field>
      <p>Tes terkait:</p>
      {eligible.map((t: any) => (
        <label className="checkbox" key={t.id}>
          <input
            type="checkbox"
            disabled={!t.snapshot.allowedSpecimens.includes(type)}
            checked={results.includes(t.id)}
            onChange={(e) =>
              setResults(
                e.target.checked
                  ? [...results, t.id]
                  : results.filter((id) => id !== t.id),
              )
            }
          />
          {t.snapshot.name}
        </label>
      ))}
      <label className="checkbox">
        <input
          type="checkbox"
          checked={rejected}
          onChange={(e) => setRejected(e.target.checked)}
        />
        Sampel ditolak
      </label>
      {rejected && (
        <Field label="Alasan penolakan">
          <textarea
            name="rejectionReason"
            required
            defaultValue={item?.rejectionReason}
          />
        </Field>
      )}
      <div className="form-footer">
        <button className="primary" disabled={busy || !results.length}>
          Simpan Spesimen
        </button>
      </div>
    </form>
  );
}
function NoteForm({ record, done }: { record: any; done: () => void }) {
  const { act, busy, allowed } = useApp();
  const [dirty, setDirty] = useState(false);
  useUnsaved(dirty);
  return (
    <form
      data-dirty={dirty}
      onChange={() => setDirty(true)}
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        act(
          () =>
            send("/records/" + record.id + "/notes", {
              revision: record.revision,
              ...(f.get("resultId") ? { resultId: f.get("resultId") } : {}),
              kind: f.get("kind"),
              text: f.get("text"),
              profession: f.get("profession"),
              source: f.get("source"),
            }),
          "Catatan klinis tersimpan",
        )
          .then(() => {
            setDirty(false);
            done();
          })
          .catch(() => {});
      }}
    >
      <Field label="Tes terkait">
        <select name="resultId" required={record.scoped}>
          <option value="">Seluruh pemeriksaan</option>
          {record.results.map((t: any) => (
            <option value={t.id} key={t.id}>
              {t.snapshot.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Jenis catatan">
        <select name="kind">
          <option value="interpretation">Interpretasi / kesimpulan</option>
          {allowed("diagnosis.write") && (
            <option value="diagnosis">Diagnosis setelah pemeriksaan</option>
          )}
          {allowed("recommendation.write") && (
            <option value="recommendation">Rekomendasi tindakan</option>
          )}
        </select>
      </Field>
      <Field label="Isi catatan">
        <textarea name="text" rows={6} required maxLength={20000} />
      </Field>
      <div className="form-grid">
        <Field label="Profesi / peran penulis">
          <input
            name="profession"
            defaultValue="Petugas pemeriksaan"
            required
            maxLength={200}
          />
        </Field>
        <Field label="Sumber catatan">
          <input
            name="source"
            required
            maxLength={200}
            placeholder="Misalnya: pemeriksaan internal"
          />
        </Field>
      </div>
      <div className="form-footer">
        <button className="primary" disabled={busy}>
          Simpan Catatan
        </button>
      </div>
    </form>
  );
}
function AttachmentForm({
  record,
  done,
  onlyReferral = false,
}: {
  record: any;
  done: () => void;
  onlyReferral?: boolean;
}) {
  const { act, busy } = useApp();
  const [purpose, setPurpose] = useState(onlyReferral ? "referral" : "support");
  const [error, setError] = useState("");
  const [dirty, setDirty] = useState(false);
  useUnsaved(dirty);
  return (
    <form
      data-dirty={dirty}
      onChange={() => setDirty(true)}
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const file = f.get("file") as File;
        setError("");
        if (file.size > 10 * 1024 * 1024) {
          setError("Ukuran maksimum 10 MB.");
          return;
        }
        if (!file.type && file.name.toLowerCase().endsWith(".dcm"))
          f.set(
            "file",
            new File([file], file.name, { type: "application/dicom" }),
          );
        f.set("revision", String(record.revision));
        if (!f.get("resultId")) f.delete("resultId");
        await act(
          () =>
            api("/records/" + record.id + "/attachments", {
              method: "POST",
              body: f,
            }),
          "Dokumen tersimpan privat",
        )
          .then(() => {
            setDirty(false);
            done();
          })
          .catch(() => {});
      }}
    >
      <Field label="Tujuan dokumen">
        <select
          name="purpose"
          value={purpose}
          onChange={(e) => setPurpose(e.target.value)}
        >
          {!onlyReferral && (
            <>
              <option value="support">Dokumen pendukung</option>
              <option value="external_original">Laporan asli mitra</option>
            </>
          )}
          <option value="referral">Surat rujukan</option>
        </select>
      </Field>
      <Field label="Tes terkait">
        <select name="resultId" required={purpose === "external_original"}>
          <option value="">Catatan pemeriksaan</option>
          {(record.results ?? []).map((t: any) => (
            <option key={t.id} value={t.id}>
              {t.snapshot.name}
            </option>
          ))}
        </select>
      </Field>
      <Field
        label="Berkas"
        hint="PDF, PNG, JPEG, WAV, atau DICOM asli · maksimal 10 MB"
      >
        <input
          name="file"
          type="file"
          accept=".pdf,.png,.jpg,.jpeg,.wav,.dcm"
          required
        />
      </Field>
      <p className="muted">
        Citra diagnostik dibaca melalui sistem citra fasilitas pelaksana. Berkas
        DICOM disimpan sebagai dokumen asli.
      </p>
      {error && <ErrorState message={error} />}
      <div className="form-footer">
        <button className="primary" disabled={busy}>
          Unggah Dokumen
        </button>
      </div>
    </form>
  );
}
function ReferralForm({
  record,
  catalog,
  done,
}: {
  record: any;
  catalog: any;
  done: () => void;
}) {
  const { act, busy } = useApp();
  const [type, setType] = useState(record.referral.type);
  const [sender, setSender] = useState(
    record.referral.senderOrganizationId ?? "",
  );
  const [dirty, setDirty] = useState(false);
  useUnsaved(dirty);
  return (
    <form
      data-dirty={dirty}
      onChange={() => setDirty(true)}
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const referral: any = { type };
        for (const k of [
          "senderOrganizationId",
          "unit",
          "practitionerId",
          "letterNumber",
          "letterDate",
          "reason",
          "complaint",
          "diagnosis",
        ]) {
          const value = String(f.get(k) ?? "").trim();
          if (value) referral[k] = value;
        }
        act(
          () =>
            send(
              "/records/" + record.id + "/referral",
              {
                revision: record.revision,
                referral,
                clinicalInfo: String(f.get("clinicalInfo") ?? ""),
              },
              "PATCH",
            ),
          "Rujukan tersimpan",
        )
          .then(() => {
            setDirty(false);
            done();
          })
          .catch(() => {});
      }}
    >
      <Field label="Jenis kedatangan">
        <select value={type} onChange={(e) => setType(e.target.value)}>
          <option value="self">Datang sendiri</option>
          <option value="internal">Internal</option>
          <option value="external">Eksternal</option>
        </select>
      </Field>
      {type !== "self" && (
        <div className="form-grid">
          <Field label="Fasilitas pengirim">
            <select
              name="senderOrganizationId"
              required={type === "external"}
              value={sender}
              onChange={(e) => setSender(e.target.value)}
            >
              <option value="">Pilih fasilitas</option>
              {catalog.organizations.map((o: any) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Poli / unit">
            <input
              name="unit"
              maxLength={200}
              defaultValue={record.referral.unit}
            />
          </Field>
          <Field label="Dokter pengirim">
            <select
              name="practitionerId"
              key={sender}
              defaultValue={
                catalog.practitioners.some(
                  (p: any) =>
                    p.id === record.referral.practitionerId &&
                    (!sender || p.organizationId === sender),
                )
                  ? record.referral.practitionerId
                  : ""
              }
            >
              <option value="">Belum tersedia</option>
              {catalog.practitioners
                .filter((p: any) => !sender || p.organizationId === sender)
                .map((p: any) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Nomor surat">
            <input
              name="letterNumber"
              maxLength={200}
              defaultValue={record.referral.letterNumber}
            />
          </Field>
          <Field label="Tanggal surat">
            <input
              name="letterDate"
              type="date"
              defaultValue={record.referral.letterDate}
            />
          </Field>
        </div>
      )}
      {[
        ["reason", "Alasan pemeriksaan"],
        ["complaint", "Keluhan"],
        ["diagnosis", "Diagnosis rujukan"],
      ].map(([k, l]) => (
        <Field key={k} label={l}>
          <textarea name={k} defaultValue={record.referral[k]} />
        </Field>
      ))}
      <Field label="Informasi klinis">
        <textarea name="clinicalInfo" defaultValue={record.clinicalInfo} />
      </Field>
      <div className="form-footer">
        <button className="primary" disabled={busy}>
          Simpan Rujukan
        </button>
      </div>
    </form>
  );
}

function ImagePreview({
  recordId,
  file,
  close,
}: {
  recordId: string;
  file: any;
  close: () => void;
}) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true,
      objectUrl = "";
    fetch("/api/records/" + recordId + "/attachments/" + file.id, {
      credentials: "include",
    })
      .then(async (r) => {
        if (!r.ok) throw Error("Tidak dapat mengakses gambar");
        return r.blob();
      })
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        if (active) setUrl(objectUrl);
        else URL.revokeObjectURL(objectUrl);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [recordId, file.id]);
  return (
    <Modal title={file.originalName} close={close}>
      {error ? (
        <ErrorState message={error} />
      ) : url ? (
        <div className="image-preview">
          <img src={url} alt={"Pratinjau dokumen " + file.originalName} />
          <p>Pratinjau dokumen, bukan viewer citra diagnostik.</p>
        </div>
      ) : (
        <Loading />
      )}
    </Modal>
  );
}

function ResultReview({
  result,
  record,
  readonly,
  reload,
}: {
  result: any;
  record: any;
  readonly: boolean;
  reload: () => void;
}) {
  const { allowed, act, busy } = useApp();
  const [outcome, setOutcome] = useState("");
  return (
    <section className="surface">
      <strong>
        Verifikasi tes:{" "}
        {!result.reviewState
          ? "Versi lama menggunakan pengesahan seluruh laporan"
          : result.reviewState === "approved"
            ? "Disetujui"
            : result.reviewState === "returned"
              ? "Dikembalikan"
              : "Belum disetujui"}
      </strong>
      {result.verifiedByName && (
        <p>
          {result.verifiedByName} · {fmt(result.verifiedAt)}
        </p>
      )}
      {(result.reviews ?? []).slice(0, 3).map((v: any) => (
        <p key={v.id}>
          {v.authorName} · {v.outcome} · {fmt(v.createdAt)}
          {v.comment ? " · " + v.comment : ""}
        </p>
      ))}
      {!readonly && allowed("verify") && record.status === "pending_review" && (
        <div className="button-row">
          <button disabled={busy} onClick={() => setOutcome("approved")}>
            Setujui Tes
          </button>
          <button disabled={busy} onClick={() => setOutcome("returned")}>
            Kembalikan Tes
          </button>
        </div>
      )}
      {outcome && (
        <Modal
          title={
            outcome === "approved"
              ? "Setujui tes " + result.snapshot.name
              : "Kembalikan tes"
          }
          close={() => setOutcome("")}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              act(
                () =>
                  send(
                    "/records/" +
                      record.id +
                      "/results/" +
                      result.id +
                      "/review",
                    {
                      revision: record.revision,
                      outcome,
                      ...(f.get("comment")
                        ? { comment: f.get("comment") }
                        : {}),
                    },
                  ),
                "Tinjauan tes tersimpan",
              )
                .then(() => {
                  setOutcome("");
                  reload();
                })
                .catch(() => {});
            }}
          >
            <Field label="Catatan tinjauan">
              <textarea
                name="comment"
                maxLength={20000}
                required={outcome === "returned"}
              />
            </Field>
            {outcome === "approved" && (
              <label className="checkbox">
                <input type="checkbox" required />
                Saya telah meninjau hasil, sumber, dan spesimen tes ini.
              </label>
            )}
            <button className="primary" disabled={busy}>
              Simpan Tinjauan
            </button>
          </form>
        </Modal>
      )}
    </section>
  );
}
