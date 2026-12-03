import { useEffect, useState } from "react";
import {
  Activity,
  ArrowRight,
  Beaker,
  ClipboardList,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Microscope,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { api, send, setCsrf } from "./api";
import { roleLabels } from "./roles";
import {
  AppContext,
  Badge,
  Empty,
  ErrorState,
  Field,
  fmt,
  Loading,
  useData,
} from "./ui";
import { PatientsPage } from "./Patients";
import { RecordsPage, CreateRecord } from "./Records";
import type { ExaminationSelection } from "./examinations";
import { RecordDetail } from "./RecordDetail";
import { MasterPage } from "./Master";
import { SettingsPage } from "./Settings";
import { initialWorkspace, submodules, workspaceHash } from "./submodules";
import { WorklistPage } from "./Worklists";
import { CategoryModule } from "./CategoryModule";
import { ExaminationModules } from "./ExaminationModules";
import { Notifications } from "./Notifications";
import { AssignmentPanel } from "./Assignments";
import { AiGuidelines } from "./AiGuidelines";
import { MenuSearch } from "./MenuSearch";
const menu = [
  ["summary", "Ringkasan", LayoutDashboard],
  ["patients", "Pasien", Users],
  ["records", "Pencatatan Pemeriksaan", ClipboardList],
  ["laboratory", "Hasil Laboratorium", Beaker],
  ["radiology", "Hasil Radiologi", Microscope],
  ["other", "Hasil Penunjang Lain", Activity],
  ["verify", "Verifikasi", ShieldCheck],
  ["reports", "Dokumen dan Laporan", FileText],
  ["master", "Master Data", Search],
  ["settings", "Pengguna dan Pengaturan", Settings],
] as const;
const menuGroups = [
  {
    title: "Pekerjaan utama",
    keys: ["summary", "patients", "records", "verify"],
  },
  {
    title: "Hasil pemeriksaan",
    keys: ["laboratory", "radiology", "other", "reports"],
  },
  { title: "Pengaturan", keys: ["master", "settings"] },
];
export function App() {
  const [session, setSession] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [route, setRoute] = useState<any>(initialWorkspace);
  const catalog = useData(session ? "/catalog" : null);
  const [notice, setNotice] = useState<{
    message: string;
    error?: boolean;
  } | null>(null);
  const [mobile, setMobile] = useState(false);
  const [searchMenu, setSearchMenu] = useState(false);
  const [smallScreen, setSmallScreen] = useState(window.innerWidth <= 700);
  useEffect(() => {
    const media = window.matchMedia("(max-width:700px)");
    const change = () => setSmallScreen(media.matches);
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, []);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (
        session &&
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === "k"
      ) {
        event.preventDefault();
        if (!document.querySelector('[role="dialog"]')) setSearchMenu(true);
      }
    };
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [session]);
  useEffect(() => {
    api("/auth/me")
      .then((s) => {
        setCsrf(s.csrf);
        setSession(s);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 7000);
    return () => clearTimeout(t);
  }, [notice]);
  const allowed = (permission: string) =>
    session?.permissions.includes(permission);
  const go = (page: string, id?: string, saved = false, extra: any = {}) => {
    if (
      !saved &&
      document.querySelector('[data-dirty="true"]') &&
      !window.confirm("Perubahan belum disimpan. Tinggalkan halaman?")
    )
      return;
    const next = {
      page,
      id,
      ...extra,
      ...(page === "detail"
        ? {
            origin:
              route.page === "detail"
                ? route.origin
                : {
                    page: route.page,
                    submodule: route.submodule,
                    group: route.group,
                  },
          }
        : {}),
    };
    setRoute(next);
    const hash = workspaceHash(next);
    if (hash !== window.location.hash)
      window.history.pushState({ origin: next.origin }, "", hash);
    setMobile(false);
  };
  useEffect(() => {
    const restore = () => {
      if (
        document.querySelector('[data-dirty="true"]') &&
        !window.confirm("Perubahan belum disimpan. Tinggalkan halaman?")
      ) {
        window.history.pushState(null, "", workspaceHash(route));
        return;
      }
      setCreating(false);
      setSearchMenu(false);
      setMobile(false);
      setRoute({
        ...initialWorkspace(),
        origin: window.history.state?.origin,
      });
    };
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, [route]);
  useEffect(() => {
    if (
      session &&
      ["laboratory", "radiology", "other", "master"].includes(route.page)
    )
      catalog.reload();
  }, [session?.user.id, route.page]);
  const act = async (work: () => Promise<any>, success?: string) => {
    setBusy(true);
    try {
      const result = await work();
      window.dispatchEvent(new Event("medis-data-changed"));
      if (success) setNotice({ message: success });
      return result;
    } catch (e: any) {
      if (e.status === 409) {
        window.dispatchEvent(new Event("medis-conflict"));
        if (/bersamaan|telah diubah|^Data berubah$/i.test(e.message))
          e.message =
            "Data diubah pengguna lain. Data terbaru sudah dimuat; periksa lalu simpan lagi.";
      }
      setNotice({ message: e.message, error: true });
      if (e.status === 401) setSession(null);
      throw e;
    } finally {
      setBusy(false);
    }
  };
  if (loading) return <Loading />;
  if (!session)
    return (
      <Login
        onLogin={(s) => {
          setCsrf(s.csrf);
          setSession(s);
          setRoute(initialWorkspace());
        }}
      />
    );
  const workspaceMenu = menu;
  const active =
    workspaceMenu.find((m) => m[0] === route.page) ?? workspaceMenu[0];
  const currentSections = submodules(route.page, catalog.data, session.user);
  const selectedSection =
    currentSections.find((s) => s.key === route.submodule) ??
    currentSections[0];
  const selectedKey = selectedSection?.key;
  const categoryPage = selectedSection?.kind === "category";
  const permitted = (page: string) =>
    page === "summary" ||
    page === "master" ||
    page === "settings" ||
    (page === route.page && categoryPage
      ? true
      : page === "patients"
        ? allowed("patient.read")
        : page === "records"
          ? allowed("record.create") || allowed("medical.read")
          : page === "verify"
            ? allowed("verify")
            : allowed("medical.read"));
  return (
    <AppContext.Provider
      value={{
        session,
        allowed,
        go,
        act,
        busy,
        notify: (message: string) => setNotice({ message }),
        back: () =>
          go(route.origin?.page ?? "records", undefined, false, {
            submodule: route.origin?.submodule,
            group: route.origin?.group,
          }),
        createExam: (
          patientId?: string,
          categoryId?: string,
          examination?: ExaminationSelection,
        ) => {
          setRoute({ ...route, patientId, categoryId, examination });
          setCreating(true);
        },
      }}
    >
      <div className="app-shell">
        <aside
          id="workspace-nav"
          inert={smallScreen && !mobile}
          aria-hidden={smallScreen && !mobile}
          className={"sidebar " + (mobile ? "open" : "")}
        >
          <div className="brand">
            <div className="brand-symbol">
              <Activity size={23} />
            </div>
            <div className="brand-copy">
              <strong>Medis Mandiri</strong>
              <span>Laboratorium & penunjang</span>
            </div>
            <button
              className="mobile-close icon-button"
              aria-label="Tutup menu"
              onClick={() => setMobile(false)}
            >
              <X size={18} />
            </button>
          </div>
          <nav aria-label="Menu utama">
            {menuGroups.map((group) => (
              <div className="nav-group" key={group.title}>
                <div className="nav-group-label">{group.title}</div>
                {group.keys.map((menuKey) => {
                  const [key, label, Icon] = workspaceMenu.find(
                    (item) => item[0] === menuKey,
                  )!;
                  const isActive =
                    route.page === key ||
                    (route.page === "detail" &&
                      key === (route.origin?.page ?? "records"));
                  return (
                    <button
                      key={key}
                      className={isActive ? "active" : ""}
                      aria-current={isActive ? "page" : undefined}
                      onClick={() => go(key)}
                      title={
                        !permitted(key)
                          ? "Akses dibatasi untuk peran Anda"
                          : label
                      }
                    >
                      <Icon size={18} />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>
          <div className="sidebar-footer">
            <span className="online-dot" /> Lingkungan lokal · DEMO
            <small>Data sintetis untuk evaluasi</small>
          </div>
        </aside>
        <div className="main-shell">
          <header className="topbar">
            <div className="crumb">
              <button
                className="mobile-menu icon-button"
                aria-label="Buka menu"
                aria-controls="workspace-nav"
                aria-expanded={mobile}
                onClick={() => setMobile(true)}
              >
                <Menu size={22} />
              </button>
              <button
                className="menu-search-trigger"
                onClick={() => setSearchMenu(true)}
                aria-label="Cari menu"
              >
                <Search size={18} />
                <span>Temukan menu…</span>
                <kbd>Ctrl K</kbd>
              </button>
            </div>
            <div className="account">
              <button
                className="ai-shortcut"
                onClick={() =>
                  go("master", undefined, false, { submodule: "ai-guidelines" })
                }
              >
                <Sparkles size={17} /> AI lokal
              </button>
              {allowed("medical.read") && (
                <Notifications key={session.user.id} />
              )}
              <div className="avatar small">{session.user.name[0]}</div>
              <div>
                <strong>{session.user.name}</strong>
                <small>{roleLabels[session.user.role]}</small>
              </div>
              <button
                className="icon-button"
                title="Keluar"
                aria-label="Keluar"
                onClick={() => {
                  if (
                    document.querySelector('[data-dirty="true"]') &&
                    !confirm("Perubahan belum disimpan. Keluar?")
                  )
                    return;
                  act(() => send("/auth/logout", {}))
                    .then(() => {
                      setSession(null);
                      setCsrf("");
                    })
                    .catch(() => {});
                }}
              >
                <LogOut size={18} />
              </button>
            </div>
          </header>
          <main>
            <div className="page-title">
              <div>
                <div className="eyebrow">LABORATORIUM MANDIRI</div>
                <h1>
                  {route.page === "detail" ? "Detail Pemeriksaan" : active[1]}
                </h1>
                <p>
                  {route.page === "summary"
                    ? "Pantau pasien, input hasil, penilaian, dan laporan di satu ruang kerja."
                    : route.page === "patients"
                      ? "Identitas pasien dan riwayat pemeriksaan."
                      : route.page === "verify"
                        ? "Tinjau hasil dan sahkan sesuai kewenangan Anda."
                        : "Pencatatan terstruktur, riwayat yang dapat ditelusuri."}
                </p>
              </div>
              {allowed("record.create") && route.page !== "detail" && (
                <button
                  className="primary"
                  onClick={() => {
                    setRoute({
                      ...route,
                      patientId: undefined,
                      categoryId: undefined,
                      examination: undefined,
                    });
                    setCreating(true);
                  }}
                >
                  <ClipboardList size={17} />
                  Catat Pemeriksaan
                </button>
              )}
            </div>
            <div className="demo-banner">
              <span className="badge neutral">DEMO</span>Seluruh data awal
              sintetis. Konfigurasi klinis belum tervalidasi.
            </div>
            {currentSections.length > 1 && (
              <div className="view-filter">
                <Field label="Tampilkan">
                  <select
                    value={selectedKey}
                    onChange={(e) =>
                      go(route.page, undefined, false, {
                        submodule: e.target.value,
                      })
                    }
                  >
                    {currentSections.map((s) => (
                      <option key={s.key} value={s.key}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
            )}
            {(selectedSection?.permission &&
              !allowed(selectedSection.permission)) ||
            (!permitted(route.page) && route.page !== "detail") ? (
              <Empty>
                Modul {active[1]} aktif. {selectedSection?.label}. Akses data
                pada modul ini memerlukan peran yang sesuai. Administrator dapat
                mengatur penugasan melalui Pengguna dan Pengaturan.
              </Empty>
            ) : route.page === "summary" ? (
              <Dashboard />
            ) : route.page === "patients" ? (
              <PatientsPage
                key={selectedKey}
                patientId={route.id}
                submodule={selectedKey}
              />
            ) : route.page === "detail" ? (
              <RecordDetail
                key={route.id}
                recordId={route.id}
                section={route.section}
              />
            ) : route.page === "master" && selectedKey === "ai-guidelines" ? (
              <AiGuidelines />
            ) : route.page === "master" ? (
              <MasterPage
                key={selectedKey + (route.categoryId ?? "")}
                initialTab={selectedKey}
                categoryId={route.categoryId}
              />
            ) : selectedKey === "assignments" ? (
              <AssignmentPanel />
            ) : route.page === "settings" ? (
              <SettingsPage key={selectedKey} submodule={selectedKey} />
            ) : categoryPage ? (
              catalog.loading ? (
                <Loading />
              ) : catalog.error ? (
                <ErrorState message={catalog.error} retry={catalog.reload} />
              ) : (
                <CategoryModule
                  key={selectedKey}
                  group={route.page}
                  categoryId={selectedSection.filters!.categoryId}
                  catalog={catalog.data}
                />
              )
            ) : selectedSection?.kind ? (
              <WorklistPage
                key={selectedKey}
                kind={selectedSection.kind}
                title={selectedSection.label}
                preset={selectedSection.filters}
              />
            ) : (
              <RecordsPage
                key={route.page + "-" + selectedKey + (route.group ?? "")}
                page={route.page === "notes" ? "verify" : route.page}
                title={selectedSection?.label}
                preset={{
                  ...selectedSection?.filters,
                  ...(route.group ? { group: route.group } : {}),
                  ...(route.status ? { status: route.status } : {}),
                }}
              />
            )}
          </main>
          <footer className="page-footer">
            LABORATORIUM MANDIRI{" "}
            <span>Rekam medis laboratorium & pemeriksaan penunjang</span>
          </footer>
        </div>
        {notice && (
          <div
            className={"toast " + (notice.error ? "failure" : "")}
            role={notice.error ? "alert" : "status"}
          >
            {notice.message}
            <button
              className="icon-button"
              aria-label="Tutup notifikasi"
              onClick={() => setNotice(null)}
            >
              <X size={16} />
            </button>
          </div>
        )}
        {creating && (
          <CreateRecord
            patientId={route.patientId}
            categoryId={route.categoryId}
            examination={route.examination}
            close={() => setCreating(false)}
          />
        )}
        {searchMenu && (
          <MenuSearch
            items={workspaceMenu}
            close={() => setSearchMenu(false)}
            choose={(page) => {
              setSearchMenu(false);
              go(page);
            }}
          />
        )}
      </div>
    </AppContext.Provider>
  );
}
function Login({ onLogin }: { onLogin: (s: any) => void }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [retryAt, setRetryAt] = useState(0),
    [seconds, setSeconds] = useState(0),
    [showPassword, setShowPassword] = useState(false);
  useEffect(() => {
    const update = () =>
      setSeconds(Math.max(0, Math.ceil((retryAt - Date.now()) / 1000)));
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [retryAt]);
  return (
    <div className="login-shell">
      <div className="login-intro">
        <div className="brand">
          <div className="brand-symbol">
            <Activity />
          </div>
          <div>
            LABORATORIUM<strong>MANDIRI</strong>
          </div>
        </div>
        <div>
          <div className="eyebrow">RUANG KERJA PETUGAS</div>
          <h1>
            Setiap hasil.
            <br />
            Satu riwayat yang utuh.
          </h1>
          <p>
            Rekam medis laboratorium dan pemeriksaan penunjang dalam pencatatan
            yang terstruktur.
          </p>
        </div>
        <span>Lingkungan lokal · Data DEMO</span>
      </div>
      <form
        className="login-form"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          setBusy(true);
          setError("");
          try {
            onLogin(
              await send("/auth/login", {
                username: f.get("username"),
                password: f.get("password"),
              }),
            );
          } catch (e: any) {
            setError(e.message);
            if (e.retryAfterSeconds)
              setRetryAt(Date.now() + e.retryAfterSeconds * 1000);
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="eyebrow">AKSES INTERNAL</div>
        <h2>Masuk ke ruang kerja</h2>
        <p>Masuk untuk mengelola pasien, pemeriksaan, dan laporan.</p>
        <Field label="Nama pengguna">
          <input
            autoComplete="username"
            name="username"
            required
            maxLength={200}
            autoFocus
          />
        </Field>
        <Field label="Kata sandi">
          <input
            autoComplete="current-password"
            name="password"
            type={showPassword ? "text" : "password"}
            required
            maxLength={200}
          />
        </Field>
        {error && <ErrorState message={error} />}
        <button
          type="button"
          className="text-button"
          aria-pressed={showPassword}
          onClick={() => setShowPassword(!showPassword)}
        >
          {showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
        </button>
        {seconds > 0 && (
          <p role="status">
            Coba lagi dalam {Math.floor(seconds / 60)}:
            {String(seconds % 60).padStart(2, "0")}. Administrator dapat membuka
            pembatasan melalui menu Pengguna.
          </p>
        )}
        <button className="primary" disabled={busy || seconds > 0}>
          {busy ? "Memeriksa…" : "Masuk"}
          <ArrowRight size={18} />
        </button>
        <small>Akun lokal menggunakan kata sandi dari konfigurasi DEMO.</small>
      </form>
    </div>
  );
}
function Dashboard() {
  const { allowed, go, createExam } = useContextValue();
  const metrics = useData("/summary");
  const records = useData(
    allowed("medical.read") || allowed("metadata.read")
      ? "/records?limit=6"
      : null,
  );
  if (metrics.loading) return <Loading />;
  if (metrics.error)
    return <ErrorState message={metrics.error} retry={metrics.reload} />;
  return (
    <>
      <div className="stats-grid">
        {Object.entries(metrics.data ?? {}).map(([k, v]) => (
          <button
            className="stat stat-action"
            key={k}
            onClick={() =>
              k === "patients"
                ? go("patients")
                : k === "pending"
                  ? go("verify", undefined, false, { submodule: "pending" })
                  : k === "final"
                    ? go("reports", undefined, false, { submodule: "final" })
                    : go("records", undefined, false, { status: "draft" })
            }
          >
            <span className="stat-label">
              {
                {
                  patients: "Pasien terdaftar",
                  draft: "Pemeriksaan draf",
                  pending: "Menunggu verifikasi",
                  final: "Laporan final",
                  users: "Pengguna aktif",
                  tests: "Tes aktif",
                }[k]
              }
              {k === "patients" ? (
                <Users size={20} />
              ) : k === "pending" ? (
                <ShieldCheck size={20} />
              ) : k === "final" ? (
                <FileText size={20} />
              ) : (
                <ClipboardList size={20} />
              )}
            </span>
            <strong>{String(v).padStart(2, "0")}</strong>
            <small>
              {k === "patients"
                ? "Buka daftar pasien"
                : k === "pending"
                  ? "Tinjau hasil pemeriksaan"
                  : k === "final"
                    ? "Lihat dokumen"
                    : "Lanjutkan pencatatan"}
              <ArrowRight size={14} />
            </small>
          </button>
        ))}
      </div>
      <ExaminationModules />
      <div className="dashboard-grid">
        <section className="surface recent-records">
          <div className="section-heading">
            <div>
              <h2>Pemeriksaan terbaru</h2>
              <p>Catatan yang baru masuk ke ruang kerja.</p>
            </div>
            <button className="text-button" onClick={() => go("records")}>
              Lihat semua <ArrowRight size={15} />
            </button>
          </div>
          {records.error ? (
            <ErrorState message={records.error} retry={records.reload} />
          ) : records.loading ? (
            <Loading />
          ) : !records.data?.items.length ? (
            <Empty
              title="Belum ada pemeriksaan"
              action={
                allowed("record.create") && (
                  <button className="primary" onClick={() => createExam()}>
                    Mulai pemeriksaan <ArrowRight size={16} />
                  </button>
                )
              }
            >
              Mulai dengan memilih pasien dan jenis pemeriksaan.
            </Empty>
          ) : (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>PASIEN</th>
                    <th>PEMERIKSAAN</th>
                    <th>STATUS</th>
                    <th>TINDAKAN</th>
                  </tr>
                </thead>
                <tbody>
                  {records.data.items.map((r: any) => (
                    <tr key={r.id}>
                      <td>
                        <strong>{r.patient.name}</strong>
                        <small>{r.patient.number}</small>
                      </td>
                      <td>
                        {r.number}
                        <small>{fmt(r.examinedAt)}</small>
                      </td>
                      <td>
                        <Badge status={r.status} />
                      </td>
                      <td>
                        <button
                          className="text-button"
                          onClick={() => go("detail", r.id)}
                        >
                          Buka <ArrowRight size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <aside className="workflow workspace-guide">
          <h2>Mulai dari sini</h2>
          {[
            "Tambah atau cari pasien",
            "Catat pemeriksaan dan hasil",
            "Tinjau lalu verifikasi hasil",
            "Terbitkan laporan final",
          ].map((s, i) => (
            <div className="workflow-step" key={s}>
              <span>{String(i + 1).padStart(2, "0")}</span>
              {s}
            </div>
          ))}
          <div className="guide-ai">
            <h3>
              <Sparkles size={20} /> Asisten AI lokal
            </h3>
            <p>
              Periksa kelengkapan data dan buat draf berdasarkan pedoman lokal.
            </p>
            <button
              onClick={() =>
                go("master", undefined, false, { submodule: "ai-guidelines" })
              }
            >
              Kelola pedoman AI <ArrowRight size={15} />
            </button>
          </div>
        </aside>
      </div>
    </>
  );
}
function useContextValue() {
  return useAppHook();
}
import { useApp as useAppHook } from "./ui";
