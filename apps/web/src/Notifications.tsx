import { useState } from "react";
import { Bell } from "lucide-react";
import { send } from "./api";
import {
  Badge,
  Empty,
  ErrorState,
  fmt,
  Loading,
  Modal,
  Pager,
  useApp,
  useData,
} from "./ui";
const labels: Record<string, string> = {
  assigned: "Pemeriksaan ditugaskan kepada Anda",
  submitted: "Hasil menunggu tinjauan Anda",
  returned: "Petugas penilai meminta perbaikan hasil",
  finalized: "Laporan telah disahkan",
};
export function Notifications() {
  const { go, act, busy } = useApp();
  const [open, setOpen] = useState(false),
    [page, setPage] = useState(1);
  const state = useData(
    `/notifications?page=${page}&limit=10`,
    undefined,
    true,
  );
  return (
    <>
      <button
        className="notification-button"
        aria-label={`Notifikasi pekerjaan, ${state.data?.unread ?? 0} belum dibaca`}
        onClick={() => {
          setPage(1);
          setOpen(true);
          state.reload();
        }}
      >
        <Bell size={18} />
        <span>{state.data?.unread ?? 0}</span>
      </button>
      {open && (
        <Modal title="Notifikasi pekerjaan" close={() => setOpen(false)}>
          <p className="muted">
            Membaca notifikasi tidak mengonfirmasi komunikasi hasil kritis.
            Lengkapi konfirmasi pada hasil terkait.
          </p>
          {state.loading ? (
            <Loading />
          ) : state.error ? (
            <ErrorState message={state.error} retry={state.reload} />
          ) : !state.data?.items.length ? (
            <Empty>Belum ada notifikasi pekerjaan.</Empty>
          ) : (
            <div className="notification-list">
              {state.data.items.map((n: any) => (
                <div key={n.id} className={!n.readAt ? "unread" : ""}>
                  <div>
                    <strong>{labels[n.kind] ?? "Pembaruan pemeriksaan"}</strong>
                    <p className="mono">{n.record.number}</p>
                    <small>
                      {fmt(n.createdAt)} ·{" "}
                      {n.readAt ? "Sudah dibaca" : "Belum dibaca"}
                    </small>
                    <Badge status={n.record.status} />
                  </div>
                  <button
                    disabled={busy}
                    onClick={() =>
                      act(() =>
                        send(`/notifications/${n.id}/read`, {}, "PATCH"),
                      )
                        .then(() => {
                          setOpen(false);
                          go("detail", n.record.id, false, {
                            section: "results",
                          });
                        })
                        .catch(() => {})
                    }
                  >
                    Buka pemeriksaan
                  </button>
                </div>
              ))}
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
        </Modal>
      )}
    </>
  );
}
