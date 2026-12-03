import { useState } from "react";
import { send } from "./api";
import { ErrorState, Field, Loading, Modal, useApp, useData } from "./ui";

export function DoctorAssignment({
  record,
  close,
  done,
}: {
  record: any;
  close: () => void;
  done: () => void;
}) {
  const { act, busy } = useApp();
  const staff = useData("/staff");
  const [reviewer, setReviewer] = useState(record.reviewerId ?? "");
  const [error, setError] = useState("");
  const doctors = staff.data ?? [];
  return (
    <Modal title="Pilih petugas penilai" close={close}>
      {staff.loading ? (
        <Loading />
      ) : staff.error ? (
        <ErrorState message={staff.error} retry={staff.reload} />
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setError("");
            const fields = new FormData(e.currentTarget);
            try {
              await act(
                () =>
                  send(
                    `/records/${record.id}/doctor`,
                    {
                      revision: record.revision,
                      reviewerId: reviewer || null,
                      reason: fields.get("reason"),
                    },
                    "PATCH",
                  ),
                "Petugas penilai diperbarui",
              );
              done();
            } catch (failure: any) {
              setError(failure.message);
            }
          }}
        >
          <p>
            Petugas pilihan menerima hasil untuk penilaian, diagnosis,
            rekomendasi tindakan dan verifikasi. Penugasan dapat diubah saat
            pemeriksaan masih draf.
          </p>
          <Field label="Petugas penilai">
            <select
              value={reviewer}
              onChange={(e) => setReviewer(e.target.value)}
              required
            >
              <option value="">Pilih petugas penilai</option>
              {doctors.map((doctor: any) => (
                <option value={doctor.id} key={doctor.id}>
                  {doctor.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Alasan pemilihan atau perubahan penilai">
            <textarea name="reason" required maxLength={20000} />
          </Field>
          {error && <ErrorState message={error} />}
          <div className="form-footer">
            <button type="button" onClick={close}>
              Batal
            </button>
            <button className="primary" disabled={busy}>
              Simpan Penilai
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
