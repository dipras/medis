import { useState } from "react";
import { send } from "./api";
import { roleLabels } from "./roles";
import {
  Empty,
  ErrorState,
  Field,
  fmt,
  Loading,
  Modal,
  Pager,
  useApp,
  useData,
  useUnsaved,
} from "./ui";
export function AssignmentPanel() {
  const { allowed } = useApp();
  const [page, setPage] = useState(1),
    [q, setQ] = useState(""),
    [editing, setEditing] = useState<any>(null);
  const state = useData(
    allowed("record.assign") ? "/assignments/search" : null,
    { q, page, limit: 10 },
    true,
  );
  if (!allowed("record.assign"))
    return (
      <Empty>
        Penugasan dikelola oleh administrator atau petugas pendaftaran.
      </Empty>
    );
  return (
    <section className="surface">
      <div className="section-heading">
        <div>
          <h2>Penugasan petugas input</h2>
          <p>
            Ganti petugas input pada draf. Hasil dan alasan pengembalian tetap
            tersimpan.
          </p>
        </div>
        <button onClick={state.reload}>Perbarui</button>
      </div>
      <Field label="Cari nomor pemeriksaan untuk penugasan">
        <input
          value={q}
          maxLength={200}
          placeholder="EX-…"
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
        />
      </Field>
      {state.loading ? (
        <Loading />
      ) : state.error ? (
        <ErrorState message={state.error} retry={state.reload} />
      ) : !state.data?.items.length ? (
        <Empty>Tidak ada draf yang dapat ditugaskan ulang.</Empty>
      ) : (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>PEMERIKSAAN</th>
                <th>PETUGAS INPUT</th>
                <th>AKSI</th>
              </tr>
            </thead>
            <tbody>
              {state.data.items.map((r: any) => (
                <tr key={r.id}>
                  <td>
                    <strong className="mono">{r.number}</strong>
                    <small>{fmt(r.examinedAt)}</small>
                    {r.patient && (
                      <small>
                        {r.patient.name} · {r.patient.number}
                      </small>
                    )}
                  </td>
                  <td>{r.assignedTo.name}</td>
                  <td>
                    <button onClick={() => setEditing(r)}>Ganti petugas</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {state.data && (
        <Pager
          page={page}
          total={state.data.total}
          limit={10}
          onChange={setPage}
        />
      )}
      {editing && (
        <AssignmentDialog
          record={editing}
          close={() => setEditing(null)}
          done={() => {
            setEditing(null);
            state.reload();
          }}
        />
      )}
    </section>
  );
}
export function AssignmentDialog({
  record,
  close,
  done,
}: {
  record: any;
  close: () => void;
  done: () => void;
}) {
  const { act, busy } = useApp(),
    staff = useData("/staff");
  const [error, setError] = useState(""),
    [dirty, setDirty] = useState(false);
  useUnsaved(dirty);
  const exit = () => {
    if (!dirty || confirm("Perubahan penugasan belum disimpan. Tutup?"))
      close();
  };
  return (
    <Modal title="Ganti petugas input" close={exit}>
      <p>
        {record.number} · Petugas saat ini: {record.assignedTo?.name}
      </p>
      {staff.loading ? (
        <Loading />
      ) : staff.error ? (
        <ErrorState message={staff.error} retry={staff.reload} />
      ) : (
        <form
          data-dirty={dirty}
          onChange={() => setDirty(true)}
          onSubmit={async (e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            setError("");
            try {
              await act(
                () =>
                  send(
                    `/records/${record.id}/assignment`,
                    {
                      revision: record.revision,
                      assignedToId: form.get("assignedToId"),
                      reason: form.get("reason"),
                    },
                    "PATCH",
                  ),
                "Penugasan berhasil diubah",
              );
              setDirty(false);
              done();
            } catch (error: any) {
              setError(error.message);
            }
          }}
        >
          <Field label="Petugas input baru">
            <select name="assignedToId" required defaultValue="">
              <option value="">Pilih petugas input</option>
              {staff.data
                .filter((u: any) => u.id !== record.assignedToId)
                .map((u: any) => (
                  <option key={u.id} value={u.id}>
                    {u.name} · {roleLabels[u.role]}
                  </option>
                ))}
            </select>
          </Field>
          <Field
            label="Alasan perubahan penugasan"
            hint="Tuliskan alasan operasional, misalnya pergantian jadwal petugas."
          >
            <input name="reason" required maxLength={200} />
          </Field>
          {error && <ErrorState message={error} />}
          <div className="button-row">
            <button type="button" onClick={exit}>
              Batal
            </button>
            <button className="primary" disabled={busy}>
              Simpan penugasan
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
