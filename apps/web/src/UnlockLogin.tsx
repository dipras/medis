import { useState } from "react";
import { send } from "./api";
import { ErrorState, Field, Modal, useApp } from "./ui";
export function UnlockLogin({
  user,
  close,
  done,
}: {
  user: any;
  close: () => void;
  done: () => void;
}) {
  const { act, busy } = useApp();
  const [error, setError] = useState("");
  return (
    <Modal title="Buka pembatasan login" close={close}>
      <p>
        Akun: <strong>{user.username}</strong>. Kata sandi tetap sama.
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          setError("");
          try {
            await act(
              () =>
                send(`/users/${user.id}/unlock-login`, {
                  reason: form.get("reason"),
                  resetCurrentNetwork: form.get("network") === "on",
                }),
              "Pembatasan login dibuka",
            );
            done();
          } catch (error: any) {
            setError(error.message);
          }
        }}
      >
        <Field label="Alasan membuka pembatasan">
          <input name="reason" required maxLength={200} />
        </Field>
        <label className="check">
          <input type="checkbox" name="network" />
          Reset juga pembatasan jaringan koneksi ini
        </label>
        <p className="muted">
          Pilih reset jaringan bila beberapa akun pada koneksi yang sama ikut
          dibatasi. Tindakan dan alasannya tercatat pada audit.
        </p>
        {error && <ErrorState message={error} />}
        <div className="button-row">
          <button type="button" onClick={close}>
            Batal
          </button>
          <button className="primary" disabled={busy}>
            Buka pembatasan
          </button>
        </div>
      </form>
    </Modal>
  );
}
