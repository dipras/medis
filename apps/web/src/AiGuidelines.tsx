import { useState } from "react";
import { send } from "./api";
import {
  Empty,
  ErrorState,
  Field,
  Loading,
  Modal,
  useApp,
  useData,
  useUnsaved,
} from "./ui";
type Guideline = {
  id: string;
  code: string;
  title: string;
  version: number;
  reference: string;
  content: string;
  categoryIds: string[];
  status: string;
  revision: number;
};
type Category = { id: string; name: string };
export function AiGuidelines() {
  const { act, busy } = useApp();
  const state = useData("/ai/guidelines"),
    catalog = useData("/catalog");
  const model = useData("/ai/status");
  const [editing, setEditing] = useState<Partial<Guideline> | null>(null),
    [query, setQuery] = useState("");
  const [approval, setApproval] = useState<Guideline | null>(null);
  if (state.loading || catalog.loading) return <Loading />;
  if (state.error || catalog.error)
    return (
      <ErrorState
        message={state.error || catalog.error}
        retry={() => {
          state.reload();
          catalog.reload();
        }}
      />
    );
  const entries = (state.data as Guideline[]).filter((d) =>
    (d.title + " " + d.code).toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <>
      <section className="surface">
        <div className="section-heading">
          <div>
            <h2>Pedoman AI lokal</h2>
            <p>
              SOP dan pedoman fasilitas untuk pencarian sumber. Hanya versi
              disetujui yang digunakan oleh asisten.
            </p>
          </div>
          <button
            className="primary"
            onClick={() => setEditing({ version: 1 })}
          >
            Tambah Pedoman
          </button>
        </div>
        <div className="ai-body ai-model-status">
          <p>
            <strong>AI lokal</strong> ·{" "}
            {model.loading
              ? "Memeriksa model…"
              : (model.data?.message ?? "Status model belum tersedia.")}
            <small>{model.data?.model}</small>
          </p>
          <button onClick={model.reload} disabled={busy}>
            Periksa AI lokal
          </button>
        </div>
        <div className="toolbar">
          <Field label="Cari pedoman AI">
            <input value={query} onChange={(e) => setQuery(e.target.value)} />
          </Field>
        </div>
        {!entries.length ? (
          <Empty>
            Belum ada pedoman. Masukkan SOP yang telah ditinjau fasilitas;
            contoh klinis tidak ditambahkan otomatis.
          </Empty>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Pedoman</th>
                  <th>Sumber / versi</th>
                  <th>Status</th>
                  <th>Tindakan</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((d) => (
                  <tr key={d.id}>
                    <td>
                      <strong>{d.title}</strong>
                      <small>{d.code}</small>
                      <details>
                        <summary>Baca isi pedoman</summary>
                        <p className="ai-guideline-content">{d.content}</p>
                      </details>
                    </td>
                    <td>
                      {d.reference}
                      <small>Versi {d.version}</small>
                    </td>
                    <td>
                      {d.status === "approved"
                        ? "Disetujui"
                        : d.status === "retired"
                          ? "Diarsipkan"
                          : "Draf"}
                    </td>
                    <td>
                      <div className="worklist-actions">
                        {d.status === "draft" && (
                          <button
                            disabled={busy}
                            onClick={() => setApproval(d)}
                          >
                            Tinjau dan setujui
                          </button>
                        )}
                        <button
                          disabled={busy}
                          onClick={() =>
                            setEditing({
                              ...d,
                              version:
                                Math.max(
                                  ...(state.data as Guideline[])
                                    .filter((g) => g.code === d.code)
                                    .map((g) => g.version),
                                ) + 1,
                            })
                          }
                        >
                          Buat versi baru
                        </button>
                        {d.status === "approved" && (
                          <button
                            disabled={busy}
                            onClick={() => {
                              if (
                                confirm(
                                  "Arsipkan pedoman ini? Asisten akan berhenti menggunakannya.",
                                )
                              )
                                act(() =>
                                  send(
                                    "/ai/guidelines/" + d.id + "/retire",
                                    { revision: d.revision },
                                    "PATCH",
                                  ),
                                )
                                  .then(state.reload)
                                  .catch(() => {});
                            }}
                          >
                            Arsipkan pedoman
                          </button>
                        )}
                        {d.status === "draft" && (
                          <button
                            disabled={busy}
                            onClick={() => {
                              if (confirm("Hapus draf pedoman ini?"))
                                act(() =>
                                  send(
                                    "/ai/guidelines/" + d.id,
                                    { revision: d.revision },
                                    "DELETE",
                                  ),
                                )
                                  .then(state.reload)
                                  .catch(() => {});
                            }}
                          >
                            Hapus draf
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
      </section>
      {editing && (
        <Modal title="Pedoman AI baru" close={() => setEditing(null)}>
          <GuidelineForm
            item={editing}
            categories={catalog.data.categories as Category[]}
            done={() => {
              setEditing(null);
              state.reload();
            }}
          />
        </Modal>
      )}
      {approval && (
        <Modal title="Tinjau pedoman AI" close={() => setApproval(null)}>
          <h3>
            {approval.title} · v{approval.version}
          </h3>
          <p>{approval.reference}</p>
          <p className="ai-guideline-content">{approval.content}</p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              act(
                () =>
                  send("/ai/guidelines/" + approval.id + "/approve", {
                    revision: approval.revision,
                  }),
                "Pedoman disetujui untuk pencarian lokal",
              )
                .then(() => {
                  setApproval(null);
                  state.reload();
                })
                .catch(() => {});
            }}
          >
            <label className="check-row">
              <input type="checkbox" required /> Saya telah meninjau isi,
              sumber, dan cakupan pedoman ini untuk fasilitas.
            </label>
            <div className="form-footer">
              <button className="primary" disabled={busy}>
                Setujui pedoman
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
function GuidelineForm({
  item,
  categories,
  done,
}: {
  item: Partial<Guideline>;
  categories: Category[];
  done: () => void;
}) {
  const { act, busy } = useApp();
  const [dirty, setDirty] = useState(false),
    [categoryIds, setCategoryIds] = useState(
      (item.categoryIds ?? []).filter((id) =>
        categories.some((c) => c.id === id),
      ),
    );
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
            send("/ai/guidelines", {
              code: f.get("code"),
              title: f.get("title"),
              version: Number(f.get("version")),
              reference: f.get("reference"),
              content: f.get("content"),
              categoryIds,
            }),
          "Draf pedoman tersimpan",
        )
          .then(() => {
            setDirty(false);
            done();
          })
          .catch(() => {});
      }}
    >
      <div className="form-grid">
        <Field label="Kode pedoman">
          <input
            name="code"
            required
            pattern="[A-Za-z0-9_-]{2,60}"
            defaultValue={item.code}
          />
        </Field>
        <Field label="Versi pedoman">
          <input
            type="number"
            name="version"
            min={1}
            max={10000}
            required
            defaultValue={item.version ?? 1}
          />
        </Field>
      </div>
      <Field label="Judul pedoman">
        <input
          name="title"
          required
          minLength={3}
          maxLength={200}
          defaultValue={item.title}
        />
      </Field>
      <Field label="Sumber / nomor SOP">
        <input
          name="reference"
          required
          minLength={3}
          maxLength={500}
          defaultValue={item.reference}
        />
      </Field>
      <Field label="Isi pedoman">
        <textarea
          name="content"
          required
          rows={10}
          minLength={30}
          maxLength={30000}
          defaultValue={item.content}
        />
      </Field>
      <fieldset>
        <legend>Cakupan kategori (kosong berarti semua kategori)</legend>
        <div className="ai-category-picker">
          {categories.map((c) => (
            <label className="check-row" key={c.id}>
              <input
                type="checkbox"
                checked={categoryIds.includes(c.id)}
                onChange={(e) =>
                  setCategoryIds(
                    e.target.checked
                      ? [...categoryIds, c.id]
                      : categoryIds.filter((id) => id !== c.id),
                  )
                }
              />
              {c.name}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="form-footer">
        <button className="primary" disabled={busy}>
          Simpan draf pedoman
        </button>
      </div>
    </form>
  );
}
