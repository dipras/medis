import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { send } from "./api";
import { roleLabels } from "./roles";
import { UnlockLogin } from "./UnlockLogin";
import { DateRangeFilter } from "./DateRangeFilter";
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
export function SettingsPage({
  submodule = "overview",
}: {
  submodule?: string;
}) {
  const { allowed, session } = useApp();
  const showUsers = ["overview", "users"].includes(submodule);
  const showAudit = ["overview", "audit"].includes(submodule);
  const users = useData(showUsers && allowed("users.manage") ? "/users" : null);
  const [page, setPage] = useState(1);
  const [auditFilters, setAuditFilters] = useState({
    action: "",
    from: "",
    to: "",
  });
  const [userFilters, setUserFilters] = useState({
    q: "",
    active: "",
  });
  const audit = useData(
    showAudit && allowed("audit.read")
      ? "/audit?" +
          new URLSearchParams({
            page: String(page),
            limit: "10",
            ...Object.fromEntries(
              Object.entries(auditFilters).filter(([, v]) => v !== ""),
            ),
          }).toString()
      : null,
  );
  const [editing, setEditing] = useState<any>(null);
  const [unlocking, setUnlocking] = useState<any>(null);
  return (
    <>
      {showUsers && (
        <section className="surface">
          <div className="section-heading">
            <div>
              <h2>Akun & lingkup kewenangan</h2>
              <p>
                Hak akses diterapkan oleh server untuk setiap catatan dan
                lampiran.
              </p>
            </div>
            {allowed("users.manage") && (
              <button className="primary" onClick={() => setEditing({})}>
                <Plus size={16} />
                Tambah Pengguna
              </button>
            )}
          </div>
          {allowed("users.manage") && (
            <div className="toolbar">
              <Field label="Cari pengguna">
                <input
                  value={userFilters.q}
                  onChange={(e) =>
                    setUserFilters({ ...userFilters, q: e.target.value })
                  }
                />
              </Field>
              <Field label="Status pengguna">
                <select
                  value={userFilters.active}
                  onChange={(e) =>
                    setUserFilters({ ...userFilters, active: e.target.value })
                  }
                >
                  <option value="">Semua status</option>
                  <option value="true">Aktif</option>
                  <option value="false">Nonaktif</option>
                </select>
              </Field>
            </div>
          )}
          {allowed("users.manage") ? (
            users.loading ? (
              <Loading />
            ) : users.error ? (
              <ErrorState message={users.error} retry={users.reload} />
            ) : (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>NAMA / AKUN</th>
                      <th>PERAN</th>
                      <th>AKSES</th>
                      <th>STATUS</th>
                      <th>TINDAKAN</th>
                    </tr>
                  </thead>
                  <tbody>
                    {users.data
                      ?.filter(
                        (u: any) =>
                          (!userFilters.q ||
                            (u.name + " " + u.username)
                              .toLowerCase()
                              .includes(userFilters.q.toLowerCase())) &&
                          (!userFilters.active ||
                            String(u.active) === userFilters.active),
                      )
                      .map((u: any) => (
                        <tr key={u.id}>
                          <td>
                            <strong>{u.name}</strong>
                            <small>{u.username}</small>
                          </td>
                          <td>{roleLabels[u.role]}</td>
                          <td>Seluruh modul</td>
                          <td>
                            {u.active ? "Aktif" : "Nonaktif"}
                            {u.loginBlockedUntil && (
                              <small>
                                Login dibatasi hingga {fmt(u.loginBlockedUntil)}
                              </small>
                            )}
                          </td>
                          <td>
                            <button
                              className="text-button"
                              onClick={() => setEditing(u)}
                            >
                              <Pencil size={16} />
                              Ubah
                            </button>
                            <button
                              className="text-button"
                              onClick={() => setUnlocking(u)}
                            >
                              Buka pembatasan login
                            </button>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )
          ) : (
            <div className="metadata-grid">
              <div>
                <small>AKUN ANDA</small>
                <strong>{session.user.name}</strong>
              </div>
              <div>
                <small>PERAN</small>
                <strong>{roleLabels[session.user.role]}</strong>
              </div>
              <div>
                <small>SESI</small>
                <strong>Maksimal 8 jam</strong>
                <span>Keluar untuk mencabut sesi.</span>
              </div>
            </div>
          )}
        </section>
      )}
      {submodule === "roles" && <RoleMatrix />}
      {unlocking && (
        <UnlockLogin
          user={unlocking}
          close={() => setUnlocking(null)}
          done={() => {
            setUnlocking(null);
            users.reload();
          }}
        />
      )}
      {submodule === "account" && <OwnAccount />}
      {["overview", "operations"].includes(submodule) &&
        allowed("users.manage") && <OperationsPanel />}
      {showAudit && allowed("audit.read") && (
        <section className="surface">
          <div className="section-heading">
            <div>
              <h2>Jejak audit</h2>
              <p>
                Akses, perubahan, pengesahan, dan ekspor; tanpa salinan isi
                medis.
              </p>
            </div>
          </div>
          <DateRangeFilter
            title="Tanggal aktivitas audit"
            fromLabel="Audit dari tanggal"
            toLabel="Audit sampai tanggal"
            value={{ from: auditFilters.from, to: auditFilters.to }}
            onChange={(range) => {
              setAuditFilters({ ...auditFilters, ...range });
              setPage(1);
            }}
          />
          <div className="form-grid audit-filter-fields">
            <Field label="Filter aksi audit">
              <input
                value={auditFilters.action}
                placeholder="Contoh: PASSWORD_CHANGED"
                onChange={(e) => {
                  setAuditFilters({ ...auditFilters, action: e.target.value });
                  setPage(1);
                }}
              />
            </Field>
          </div>
          {audit.loading ? (
            <Loading />
          ) : audit.error ? (
            <ErrorState message={audit.error} retry={audit.reload} />
          ) : !audit.data?.items.length ? (
            <Empty>Belum ada audit dalam lingkup ini.</Empty>
          ) : (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>WAKTU</th>
                    <th>AKSI</th>
                    <th>ID PENGGUNA</th>
                    <th>ID SUMBER DAYA</th>
                  </tr>
                </thead>
                <tbody>
                  {audit.data.items.map((e: any) => (
                    <tr key={e.id}>
                      <td>{fmt(e.createdAt)}</td>
                      <td className="mono">{e.action}</td>
                      <td className="mono">{e.userId?.slice(0, 8) ?? "—"}</td>
                      <td className="mono">
                        {e.resourceId?.slice(0, 8) ?? "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {audit.data && (
            <Pager
              page={page}
              total={audit.data.total}
              limit={10}
              onChange={setPage}
            />
          )}
        </section>
      )}
      {showUsers && editing && (
        <UserForm
          item={editing}
          close={() => setEditing(null)}
          done={() => {
            users.reload();
            setEditing(null);
          }}
        />
      )}
    </>
  );
}
function RoleMatrix() {
  const state = useData("/roles");
  const labels: Record<string, string> = {
    "catalog.write": "Kelola master",
    "catalog.examinations.write":
      "Kelola kategori, tes, parameter, templat dan panel pemeriksaan",
    "users.manage": "Kelola pengguna dan operasi",
    "audit.read": "Baca audit",
    "patient.read": "Baca identitas pasien",
    "patient.write": "Kelola identitas pasien",
    "record.create": "Catat pemeriksaan dan rujukan",
    "metadata.read": "Baca metadata pemeriksaan",
    "medical.read": "Baca seluruh hasil dalam fasilitas",
    "result.write": "Catat catatan pendukung dan komunikasi kritis",
    "result.enter": "Input hasil dan spesimen; kirim untuk verifikasi",
    "record.assign": "Ganti penugasan petugas input pada draf",
    verify: "Verifikasi dan finalisasi hasil",
    "diagnosis.write": "Catat diagnosis",
    "recommendation.write": "Catat rekomendasi tindakan",
    "critical.approve": "Konfigurasi aturan kritis",
  };
  return (
    <section className="surface">
      <div className="section-heading">
        <div>
          <h2>Kewenangan akun</h2>
          <p>
            Semua akun menggunakan peran Administrator dengan akses seluruh
            modul dalam fasilitasnya. Laporan final tetap terkunci dan setiap
            perubahan tercatat pada audit.
          </p>
        </div>
      </div>
      {state.loading ? (
        <Loading />
      ) : state.error ? (
        <ErrorState message={state.error} retry={state.reload} />
      ) : (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>PERAN</th>
                <th>KEWENANGAN</th>
              </tr>
            </thead>
            <tbody>
              {state.data.map((r: any) => (
                <tr key={r.role}>
                  <td>
                    <strong>{roleLabels[r.role]}</strong>
                  </td>
                  <td>
                    {r.permissions.map((p: string) => (
                      <span className="permission-item" key={p}>
                        {labels[p] ?? p}
                      </span>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
function OwnAccount() {
  const { session, act, busy } = useApp();
  const sessions = useData("/auth/sessions");
  const [dirty, setDirty] = useState(false),
    [error, setError] = useState("");
  useUnsaved(dirty);
  return (
    <>
      <section className="surface">
        <div className="section-heading">
          <div>
            <h2>Akun dan kata sandi saya</h2>
            <p>
              {session.user.name} · {roleLabels[session.user.role]}
            </p>
          </div>
        </div>
        <form
          data-dirty={dirty}
          onChange={() => setDirty(true)}
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget,
              f = new FormData(form);
            setError("");
            if (f.get("newPassword") !== f.get("confirmation")) {
              setError("Konfirmasi kata sandi tidak sama");
              return;
            }
            act(
              () =>
                send("/auth/password", {
                  currentPassword: f.get("currentPassword"),
                  newPassword: f.get("newPassword"),
                }),
              "Kata sandi diubah dan sesi lain dicabut",
            )
              .then(() => {
                setDirty(false);
                form.reset();
                sessions.reload();
              })
              .catch(() => {});
          }}
        >
          <div className="form-grid">
            <Field label="Kata sandi saat ini">
              <input
                type="password"
                name="currentPassword"
                required
                autoComplete="current-password"
                maxLength={200}
              />
            </Field>
            <Field label="Kata sandi baru">
              <input
                type="password"
                name="newPassword"
                required
                minLength={12}
                maxLength={200}
                autoComplete="new-password"
              />
            </Field>
            <Field label="Ulangi kata sandi baru">
              <input
                type="password"
                name="confirmation"
                required
                minLength={12}
                maxLength={200}
                autoComplete="new-password"
              />
            </Field>
          </div>
          <p className="muted">
            Minimal 12 karakter. Perubahan mencabut sesi lain dan mempertahankan
            sesi ini.
          </p>
          {error && <ErrorState message={error} />}
          <button className="primary" disabled={busy}>
            Ubah kata sandi saya
          </button>
        </form>
      </section>
      <section className="surface">
        <div className="section-heading">
          <div>
            <h2>Sesi aktif saya</h2>
            <p>
              Sesi berlaku maksimal delapan jam. Token sesi tidak ditampilkan.
            </p>
          </div>
          <button
            disabled={busy}
            onClick={() =>
              act(
                () => send("/auth/sessions/revoke-other", {}),
                "Sesi lain dicabut",
              )
                .then(sessions.reload)
                .catch(() => {})
            }
          >
            Cabut sesi lain
          </button>
        </div>
        {sessions.loading ? (
          <Loading />
        ) : sessions.error ? (
          <ErrorState message={sessions.error} retry={sessions.reload} />
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>SESI</th>
                  <th>KEDALUWARSA</th>
                </tr>
              </thead>
              <tbody>
                {sessions.data.map((s: any, i: number) => (
                  <tr key={i}>
                    <td>{s.current ? "Sesi ini" : "Sesi lain"}</td>
                    <td>{fmt(s.expiresAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
function UserForm({
  item,
  close,
  done,
}: {
  item: any;
  close: () => void;
  done: () => void;
}) {
  const { act, busy } = useApp();
  const [dirty, setDirty] = useState(false);
  useUnsaved(dirty);
  const exit = () => {
    if (!dirty || confirm("Perubahan belum disimpan. Tutup pengguna?")) close();
  };
  return (
    <Modal title={item.id ? "Ubah pengguna" : "Pengguna baru"} close={exit}>
      <form
        data-dirty={dirty}
        onChange={() => setDirty(true)}
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const b: any = {
            role: "admin",
            categories: item.categories ?? [],
          };
          if (item.id) {
            b.active = f.get("active") === "on";
            if (f.get("password")) b.password = f.get("password");
          } else {
            b.name = f.get("name");
            b.username = f.get("username");
            b.password = f.get("password");
          }
          act(
            () =>
              send(
                "/users" + (item.id ? "/" + item.id : ""),
                b,
                item.id ? "PATCH" : "POST",
              ),
            "Pengguna tersimpan; sesi lama dicabut jika akun diubah",
          )
            .then(() => {
              setDirty(false);
              done();
            })
            .catch(() => {});
        }}
      >
        {!item.id && (
          <div className="form-grid">
            <Field label="Nama pengguna">
              <input
                name="username"
                autoComplete="off"
                required
                maxLength={200}
              />
            </Field>
            <Field label="Nama petugas">
              <input name="name" required maxLength={200} />
            </Field>
          </div>
        )}
        <Field
          label={item.id ? "Kata sandi baru (opsional)" : "Kata sandi"}
          hint="Minimal 12 karakter."
        >
          <input
            name="password"
            type="password"
            autoComplete="new-password"
            required={!item.id}
            minLength={12}
            maxLength={200}
          />
        </Field>
        <Field label="Peran">
          <input value="Administrator" readOnly />
        </Field>
        {item.id && (
          <label className="checkbox">
            <input name="active" type="checkbox" defaultChecked={item.active} />
            Akun aktif
          </label>
        )}
        <p>
          Seluruh akun dapat mengelola pasien, master data, input hasil,
          diagnosis, rekomendasi tindakan dan verifikasi laporan.
        </p>
        <div className="form-footer">
          <button className="primary" disabled={busy}>
            Simpan Pengguna
          </button>
        </div>
      </form>
    </Modal>
  );
}

function OperationsPanel() {
  const { act, busy } = useApp(),
    state = useData("/operations");
  if (state.loading) return <Loading />;
  if (state.error)
    return <ErrorState message={state.error} retry={state.reload} />;
  const s = state.data;
  return (
    <section className="surface">
      <div className="section-heading">
        <div>
          <h2>Pencadangan & layanan lokal</h2>
          <p>
            Backup mengenkripsi database dan lampiran serta memeriksa seluruh
            hash. Kunci pemulihan disimpan terpisah dari folder backup.
          </p>
        </div>
        <button onClick={state.reload}>Perbarui Status</button>
      </div>
      <div className="metadata-grid">
        <div>
          <small>PEKERJA BACKUP</small>
          <strong>{s.workerOnline ? "Aktif" : "Belum terhubung"}</strong>
        </div>
        <div>
          <small>PEMINDAI UNGGAHAN</small>
          <strong>
            {s.scannerConfigured
              ? s.scannerReady
                ? "Siap memindai; unggahan ditolak saat pemindai gagal"
                : "Tidak terhubung; unggahan ditolak"
              : "Mode pengembangan tanpa pemindai"}
          </strong>
        </div>
        <div>
          <small>KONEKSI</small>
          <strong>{s.https ? "HTTPS" : "HTTP lokal"}</strong>
          <span>{s.timeZone}</span>
        </div>
        <div>
          <small>BACKUP TERAKHIR BERHASIL</small>
          <strong>
            {s.lastSuccess ? fmt(s.lastSuccess) : "Belum tersedia"}
          </strong>
        </div>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          act(
            () =>
              send("/operations/schedule", {
                enabled: f.get("enabled") === "on",
                intervalHours: Number(f.get("intervalHours")),
              }),
            "Jadwal tersimpan",
          )
            .then(state.reload)
            .catch(() => {});
        }}
      >
        <div className="form-grid">
          <Field label="Interval backup (jam)">
            <input
              name="intervalHours"
              type="number"
              min="1"
              max="168"
              required
              defaultValue={s.config.intervalHours}
            />
          </Field>
          <label className="checkbox">
            <input
              name="enabled"
              type="checkbox"
              defaultChecked={s.config.enabled}
            />
            Aktifkan backup otomatis
          </label>
        </div>
        <div className="button-row">
          <button disabled={busy}>Simpan Jadwal</button>
          <button
            type="button"
            disabled={busy || !s.workerOnline || !!s.running}
            onClick={() =>
              act(() => send("/operations/backup", {}), "Backup masuk antrean")
                .then(state.reload)
                .catch(() => {})
            }
          >
            Cadangkan Sekarang
          </button>
        </div>
      </form>
      {s.running && (
        <p role="status">
          Backup sedang berjalan. Perbarui status untuk melihat hasil.
        </p>
      )}
      {s.error && <p role="alert">{s.error}</p>}
      {(s.history ?? []).length > 0 && (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>WAKTU</th>
                <th>STATUS</th>
                <th>FOLDER BACKUP</th>
              </tr>
            </thead>
            <tbody>
              {s.history.map((j: any) => (
                <tr key={j.id}>
                  <td>{fmt(j.completedAt)}</td>
                  <td>
                    {j.status === "completed"
                      ? "Berhasil, terenkripsi"
                      : "Gagal; periksa layanan/berkas"}
                  </td>
                  <td className="mono">{j.name}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
