import { useState } from "react";
import { send } from "./api";
import { ErrorState, Modal, useApp } from "./ui";
export type MasterKind = "categories" | "tests" | "templates" | "panels";
export function DeleteMaster({
  kind,
  item,
  catalog,
  close,
  done,
}: {
  kind: MasterKind;
  item: any;
  catalog: any;
  close: () => void;
  done: () => void;
}) {
  const { act, busy } = useApp();
  const [confirmed, setConfirmed] = useState(false),
    [error, setError] = useState("");
  const count =
    kind === "categories"
      ? catalog.tests.filter((t: any) => t.categoryId === item.id).length
      : 0;
  return (
    <Modal
      title={
        kind === "categories"
          ? "Hapus submodul pemeriksaan"
          : "Hapus master pemeriksaan"
      }
      close={close}
    >
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          setError("");
          try {
            await act(
              () =>
                send(
                  "/catalog/" + kind + "/" + item.id,
                  item.version ? { version: item.version } : {},
                  "DELETE",
                ),
              "Master berhasil dihapus",
            );
            done();
          } catch (error: any) {
            setError(error.message);
          }
        }}
      >
        <p>
          Hapus <strong>{item.name}</strong> dari master dan pilihan
          pemeriksaan?
        </p>
        {kind === "categories" && (
          <p>
            {count} tes di submodul ini juga akan dihapus dari pilihan baru.
          </p>
        )}
        {(["categories", "tests"] as string[]).includes(kind) && (
          <p>
            Panel yang memakai tes tersebut ikut dinonaktifkan dan dapat disusun
            ulang melalui master panel.
          </p>
        )}
        <p>
          Riwayat pemeriksaan dan laporan pasien tetap tersimpan. Nama dan kode
          ini dapat digunakan kembali setelah dihapus.
        </p>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
          />
          Saya yakin menghapus master ini
        </label>
        {error && <ErrorState message={error} />}
        <div className="form-footer">
          <button type="button" onClick={close}>
            Batal
          </button>
          <button className="danger-button" disabled={busy || !confirmed}>
            Hapus master
          </button>
        </div>
      </form>
    </Modal>
  );
}
