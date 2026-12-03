import { useState } from "react";
import { BrainCircuit, RefreshCw } from "lucide-react";
import { send } from "./api";
import {
  Empty,
  ErrorState,
  Field,
  Loading,
  useApp,
  useData,
  useUnsaved,
} from "./ui";
type Source = {
  id: string;
  title: string;
  code: string;
  version: number;
  reference: string;
  excerpt: string;
};
type Assessment = {
  revision: number;
  checks: { code: string; severity: string; message: string }[];
  facts: {
    id: string;
    test: string;
    parameter: string;
    value: string;
    unit: string;
    reference: string;
    assessment: string;
  }[];
  sources: Source[];
};
type Draft = {
  text: string;
  token: string;
  revision: number;
  model: string;
  mode: string;
  sources: Source[];
};
const labels: Record<string, string> = {
  low: "Di bawah rujukan",
  high: "Di atas rujukan",
  within: "Dalam rujukan",
  missing: "Belum dapat dinilai",
  unassessed: "Perlu penilaian manual",
};
export function AiAssistant({
  recordId,
  revision,
  done,
}: {
  recordId: string;
  revision: number;
  done: () => void;
}) {
  const { act, busy } = useApp();
  const assessmentState = useData("/ai/records/" + recordId + "/assessment");
  const statusState = useData("/ai/status");
  const assessment = assessmentState.data as Assessment | null;
  const [draft, setDraft] = useState<Draft | null>(null),
    [text, setText] = useState("");
  const [reviewed, setReviewed] = useState(false),
    [profession, setProfession] = useState("Petugas penilai");
  const [error, setError] = useState("");
  useUnsaved(!!draft);
  async function generate(mode: "structured" | "llm") {
    setError("");
    if (document.querySelector('[data-dirty="true"]')) {
      setError(
        "Simpan perubahan hasil atau buang draf sebelumnya sebelum membuat ringkasan.",
      );
      return;
    }
    try {
      const value = (await act(() =>
        send("/ai/records/" + recordId + "/draft", { revision, mode }),
      )) as Draft;
      setDraft(value);
      setText(value.text);
      setReviewed(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Draf belum berhasil dibuat.");
    }
  }
  return (
    <section
      id="record-ai"
      className="surface ai-assistant"
      data-dirty={draft ? "true" : undefined}
    >
      <div className="section-heading">
        <div>
          <h2>
            <BrainCircuit size={20} /> Asisten Ringkasan Hasil
          </h2>
          <p>
            Pemrosesan lokal. Ringkasan menjadi catatan hanya setelah Anda
            meninjau dan menyimpannya.
          </p>
        </div>
        <span className="badge neutral">LOKAL</span>
      </div>
      <div className="ai-body">
        <p className="ai-notice">
          Draf dapat mengandung kesalahan. Cocokkan dengan hasil asli dan
          pedoman. Penetapan diagnosis, tindakan, dan finalisasi tetap melalui
          penilai.
        </p>
        <div className="ai-model-status">
          <p>
            {statusState.loading
              ? "Memeriksa model lokal…"
              : (statusState.data?.message ?? "Status model belum tersedia.")}
            <small> Model: {statusState.data?.model ?? "Ollama lokal"}.</small>
          </p>
          <button
            aria-label="Periksa ulang AI lokal"
            onClick={statusState.reload}
            disabled={busy}
          >
            <RefreshCw size={15} /> Periksa ulang
          </button>
        </div>
        {assessmentState.loading ? (
          <Loading />
        ) : assessmentState.error ? (
          <ErrorState
            message={assessmentState.error}
            retry={assessmentState.reload}
          />
        ) : (
          assessment && (
            <>
              <h3>Pemeriksaan data</h3>
              {assessment.checks.length ? (
                <ul className="ai-checks">
                  {assessment.checks.map((check, i) => (
                    <li
                      key={check.code + i}
                      className={"ai-check-" + check.severity}
                    >
                      <strong>
                        {check.severity === "critical"
                          ? "KRITIS"
                          : check.severity === "warning"
                            ? "PERIKSA"
                            : "INFORMASI"}
                      </strong>{" "}
                      {check.message}
                    </li>
                  ))}
                </ul>
              ) : (
                <p>
                  Tidak ada peringatan dari aturan yang tersedia. Hasil tetap
                  memerlukan penilaian.
                </p>
              )}
              <details>
                <summary>
                  Data hasil yang digunakan ({assessment.facts.length}{" "}
                  parameter)
                </summary>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Tes / parameter</th>
                        <th>Nilai asli</th>
                        <th>Rujukan</th>
                        <th>Penanda</th>
                      </tr>
                    </thead>
                    <tbody>
                      {assessment.facts.map((f) => (
                        <tr key={f.id}>
                          <td>
                            {f.test}
                            <small>{f.parameter}</small>
                          </td>
                          <td>
                            {f.value} {f.unit}
                          </td>
                          <td>{f.reference}</td>
                          <td>{labels[f.assessment]}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
              <SourceList sources={assessment.sources} />
              <div className="button-row ai-actions">
                <button
                  className="primary"
                  disabled={
                    busy ||
                    !!draft ||
                    !statusState.data?.ready ||
                    !assessment.facts.length
                  }
                  onClick={() => generate("llm")}
                >
                  Buat draf AI lokal
                </button>
                <button
                  disabled={busy || !!draft || !assessment.facts.length}
                  onClick={() => generate("structured")}
                >
                  Buat ringkasan terstruktur
                </button>
              </div>
            </>
          )
        )}
        {error && (
          <div role="alert" className="error">
            {error}
          </div>
        )}
        {draft && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              act(
                () =>
                  send("/ai/records/" + recordId + "/accept", {
                    revision: draft.revision,
                    token: draft.token,
                    reviewed,
                    text,
                    profession,
                  }),
                "Ringkasan yang ditinjau tersimpan sebagai interpretasi",
              )
                .then(() => {
                  setDraft(null);
                  done();
                })
                .catch((e: Error) => setError(e.message));
            }}
          >
            <div className="ai-draft-heading">
              <h3>Draf untuk ditinjau</h3>
              <span className="badge neutral">
                {draft.mode === "llm" ? "AI · " + draft.model : "Aturan lokal"}
              </span>
            </div>
            <Field label="Draf ringkasan hasil">
              <textarea
                rows={10}
                maxLength={15000}
                required
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  setReviewed(false);
                }}
              />
            </Field>
            <Field label="Profesi penilai ringkasan">
              <input
                value={profession}
                onChange={(e) => setProfession(e.target.value)}
                required
                minLength={2}
                maxLength={200}
              />
            </Field>
            <label className="check-row">
              <input
                type="checkbox"
                checked={reviewed}
                onChange={(e) => setReviewed(e.target.checked)}
                required
              />{" "}
              Saya telah mencocokkan ringkasan dengan hasil asli dan meninjau
              sumber yang digunakan.
            </label>
            <div className="button-row ai-actions">
              <button
                className="primary"
                disabled={busy || !reviewed || text.trim().length < 10}
              >
                Simpan sebagai interpretasi
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setDraft(null);
                  setReviewed(false);
                  setError("");
                }}
              >
                Buang draf
              </button>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}
function SourceList({ sources }: { sources: Source[] }) {
  return (
    <details className="ai-sources">
      <summary>Pedoman lokal relevan ({sources.length})</summary>
      {!sources.length ? (
        <Empty>
          Belum ada pedoman disetujui yang cocok. Tambahkan melalui Master Data
          → Pedoman AI lokal. Ringkasan hanya memakai data pemeriksaan.
        </Empty>
      ) : (
        sources.map((source) => (
          <article key={source.id}>
            <strong>
              {source.code} v{source.version} · {source.title}
            </strong>
            <p>{source.reference}</p>
            <blockquote>{source.excerpt}</blockquote>
          </article>
        ))
      )}
    </details>
  );
}
