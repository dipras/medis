import { useState } from "react";
import { ArrowRight, Download, ScanLine } from "lucide-react";
import { download, send } from "./api";
import {
  ErrorState,
  Field,
  fmt,
  Loading,
  Modal,
  PatientIdentity,
  useApp,
  useData,
} from "./ui";
export function SpecimenLabelDialog({
  recordId,
  specimenId,
  version,
  close,
}: {
  recordId: string;
  specimenId: string;
  version?: number | null;
  close: () => void;
}) {
  const { act, busy } = useApp();
  const [format, setFormat] = useState("a4");
  const [copies, setCopies] = useState(1);
  const path = "/records/" + recordId + "/specimens/" + specimenId;
  const label = useData(
    path + "/label-data" + (version ? "?version=" + version : ""),
  );
  const data = label.data;
  return (
    <Modal title="Cetak label spesimen" close={close}>
      {label.loading ? (
        <Loading />
      ) : label.error ? (
        <ErrorState message={label.error} retry={label.reload} />
      ) : (
        data && (
          <>
            <PatientIdentity patient={data.patient} />
            <div className="clinical-note">
              <strong className="mono">{data.specimen.barcode}</strong>
              <p>
                {data.specimen.label} · {data.specimen.type}
              </p>
              <p>
                {data.recordNumber} · Diambil {fmt(data.specimen.collectedAt)}
              </p>
              <p>
                {data.version
                  ? "Salinan laporan versi " + data.version
                  : "Draf saat ini"}
              </p>
              {data.specimen.rejected && (
                <p className="warning">
                  Spesimen ditolak. Status penolakan ikut tercetak.
                </p>
              )}
              {data.status === "cancelled" && (
                <p className="warning">
                  Pemeriksaan dibatalkan. Status pembatalan ikut tercetak.
                </p>
              )}
            </div>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                const query = new URLSearchParams({
                  format,
                  copies: String(copies),
                  ...(version ? { version: String(version) } : {}),
                });
                act(
                  () =>
                    download(
                      path + "/label?" + query,
                      "label-" + data.specimen.barcode + ".pdf",
                    ),
                  "PDF label diunduh",
                ).catch(() => {});
              }}
            >
              <div className="form-grid">
                <Field label="Format cetak label">
                  <select
                    value={format}
                    onChange={(e) => setFormat(e.target.value)}
                  >
                    <option value="a4">A4 — kartu label 90 × 60 mm</option>
                    <option value="thermal">
                      Label 90 × 60 mm — satu per halaman
                    </option>
                  </select>
                </Field>
                <Field label="Jumlah salinan label">
                  <input
                    type="number"
                    min={1}
                    max={10}
                    required
                    value={copies}
                    onChange={(e) => setCopies(Number(e.target.value))}
                  />
                </Field>
              </div>
              <p className="muted">
                Periksa identitas dan spesimen sebelum mencetak. Buka PDF dan
                gunakan ukuran sebenarnya / skala 100%. Barcode hanya memuat
                kode spesimen.
              </p>
              <div className="form-footer">
                <button className="primary" disabled={busy}>
                  <Download size={16} />
                  Unduh PDF label
                </button>
              </div>
            </form>
          </>
        )
      )}
    </Modal>
  );
}
export function SpecimenLookup() {
  const { go } = useApp();
  const [barcode, setBarcode] = useState("");
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  return (
    <div className="specimen-lookup">
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (loading) return;
          setResult(null);
          setError("");
          setLoading(true);
          try {
            setResult(
              await send("/specimens/lookup", { barcode: barcode.trim() }),
            );
          } catch (err) {
            setError(
              err instanceof Error ? err.message : "Pencarian spesimen gagal",
            );
          } finally {
            setLoading(false);
          }
        }}
      >
        <Field label="Pindai atau masukkan barcode spesimen">
          <input
            value={barcode}
            maxLength={22}
            required
            pattern="SP-[1-9][0-9]{0,18}"
            placeholder="SP-10000001"
            autoComplete="off"
            disabled={loading}
            onChange={(e) => {
              setBarcode(e.target.value);
              setResult(null);
              setError("");
            }}
          />
        </Field>
        <button disabled={loading}>
          <ScanLine size={16} />
          {loading ? "Mencari…" : "Cari barcode"}
        </button>
      </form>
      <p className="muted">
        Scanner USB dapat mengisi kolom ini dan mengirim Enter. Periksa pasien
        sebelum membuka catatan atau memperbarui penerimaan.
      </p>
      {error && <ErrorState message={error} />}
      {result && (
        <div aria-live="polite" className="clinical-note">
          <PatientIdentity patient={result.record.patient} />
          <p>
            {result.specimen.barcode} · {result.specimen.label} ·{" "}
            {result.specimen.type}
          </p>
          <p>
            {result.record.number} ·{" "}
            {result.specimen.rejected
              ? "Spesimen ditolak"
              : result.specimen.receivedAt
                ? "Spesimen diterima"
                : "Spesimen belum diterima"}
          </p>
          <button
            onClick={() =>
              go("detail", result.record.id, false, { section: "specimens" })
            }
          >
            Buka pemeriksaan spesimen <ArrowRight size={16} />
          </button>
        </div>
      )}
    </div>
  );
}
