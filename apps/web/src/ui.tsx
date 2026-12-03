import {
  createContext,
  Children,
  cloneElement,
  isValidElement,
  useId,
  ReactElement,
  useContext,
  useEffect,
  useRef,
  useState,
  ReactNode,
} from "react";
import { AlertCircle, ClipboardList, LoaderCircle, X } from "lucide-react";
import { api } from "./api";
export const AppContext = createContext<any>(null);
export const useApp = () => useContext(AppContext);
export const statusText: Record<string, string> = {
  draft: "Draf",
  pending_review: "Menunggu verifikasi",
  final: "Final",
  amended: "Final · revisi",
  cancelled: "Dibatalkan",
};
export const sexText: Record<string, string> = {
  male: "Laki-laki",
  female: "Perempuan",
  other: "Lainnya",
  unknown: "Belum diketahui",
};
export const states: Record<string, string> = {
  unavailable: "Belum tersedia",
  not_tested: "Tidak diperiksa",
  rejected: "Sampel ditolak",
  available: "Tersedia",
};
export const fmt = (value: string) =>
  new Date(value).toLocaleString("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
  });
export function Badge({ status }: { status: string }) {
  return (
    <span className={"badge " + status}>{statusText[status] ?? status}</span>
  );
}
export function useData(path: string | null, body?: any, live = false) {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const [background, setBackground] = useState(false);
  const key = JSON.stringify(body);
  const requestKey = JSON.stringify([path, key]);
  const [resolvedKey, setResolvedKey] = useState<string | null>(null);
  useEffect(() => {
    if (!path || !live) return;
    const refresh = () => {
      if (!document.hidden && !document.querySelector('[data-dirty="true"]')) {
        setBackground(true);
        setTick((t) => t + 1);
      }
    };
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener("focus", refresh);
    window.addEventListener("medis-data-changed", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("medis-data-changed", refresh);
    };
  }, [path, live]);
  useEffect(() => {
    if (!path) return;
    const refresh = () => {
      setBackground(true);
      setTick((t) => t + 1);
    };
    window.addEventListener("medis-conflict", refresh);
    return () => window.removeEventListener("medis-conflict", refresh);
  }, [path]);
  useEffect(() => {
    if (!path) {
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(!background || resolvedKey !== requestKey || data === null);
    setError("");
    api(path, body ? { method: "POST", body: JSON.stringify(body) } : {})
      .then((d) => {
        if (active) setData(d);
      })
      .catch((e) => {
        if (active) {
          setData(null);
          setError(e.message);
        }
      })
      .finally(() => {
        if (active) {
          setResolvedKey(requestKey);
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [path, key, tick, background]);
  const current = Boolean(path) && resolvedKey === requestKey;
  return {
    data: current ? data : null,
    error: current ? error : "",
    loading: Boolean(path) && (loading || !current),
    reload: () => {
      setLoading(Boolean(path));
      setBackground(false);
      setTick((t) => t + 1);
    },
  };
}
export function useUnsaved(dirty: boolean) {
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (dirty) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);
}
export function Loading() {
  return (
    <div className="state">
      <LoaderCircle className="spin" size={24} /> Memuat data…
    </div>
  );
}
export function Empty({
  children,
  title,
  action,
}: {
  children: ReactNode;
  title?: string;
  action?: ReactNode;
}) {
  return (
    <div className="state empty-state">
      <ClipboardList size={28} aria-hidden="true" />
      {title && <h3>{title}</h3>}
      <p>{children}</p>
      {action && <div className="empty-action">{action}</div>}
    </div>
  );
}
export function ErrorState({
  message,
  retry,
}: {
  message: string;
  retry?: () => void;
}) {
  return (
    <div className="error" role="alert">
      <AlertCircle size={18} />
      {message}
      {retry && <button onClick={retry}>Coba lagi</button>}
    </div>
  );
}
export function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
}) {
  const inputId = useId();
  const controls = Children.toArray(children).map((child, i) =>
    i === 0 && isValidElement(child)
      ? cloneElement(child as ReactElement<any>, {
          id: inputId,
          "aria-describedby": hint ? inputId + "-hint" : undefined,
        })
      : child,
  );
  return (
    <div className="field">
      <label htmlFor={inputId}>{label}</label>
      {controls}
      {hint && <small id={inputId + "-hint"}>{hint}</small>}
    </div>
  );
}

export function Modal({
  title,
  close,
  children,
  initialFocus,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  initialFocus?: string;
}) {
  const dialogRef = useRef<HTMLElement>(null);
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const dialog = dialogRef.current!;
    const focusable = () =>
      Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]',
        ),
      ).filter((x) => x.getClientRects().length);
    const timer = setTimeout(() => {
      const preferred = initialFocus
        ? dialog.querySelector<HTMLElement>(initialFocus)
        : null;
      (preferred ?? focusable()[0])?.focus();
    }, 0);
    const listener = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeRef.current();
      if (e.key === "Tab") {
        const items = focusable();
        const first = items[0],
          last = items.at(-1);
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener("keydown", listener);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("keydown", listener);
      previous?.focus();
    };
  }, []);
  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <section
        className="modal"
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <header>
          <h2>{title}</h2>
          <button className="icon-button" aria-label="Tutup" onClick={close}>
            <X size={20} />
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}
export function Pager({
  page,
  total,
  limit,
  onChange,
}: {
  page: number;
  total: number;
  limit: number;
  onChange: (n: number) => void;
}) {
  return (
    <div className="pager">
      <span>
        {total} catatan · Halaman {page} dari{" "}
        {Math.max(1, Math.ceil(total / limit))}
      </span>
      <div>
        <button disabled={page === 1} onClick={() => onChange(page - 1)}>
          Sebelumnya
        </button>
        <button
          disabled={page * limit >= total}
          onClick={() => onChange(page + 1)}
        >
          Berikutnya
        </button>
      </div>
    </div>
  );
}
export function PatientIdentity({ patient }: { patient: any }) {
  return (
    <div className="patient-identity">
      <div className="avatar">{patient.name.slice(0, 1)}</div>
      <div>
        <strong>{patient.name}</strong>
        <span>
          {patient.number} · {sexText[patient.sex]} · Lahir{" "}
          {new Date(patient.birthDate).toLocaleDateString("id-ID")}
        </span>
      </div>
      <span className="badge neutral">Identitas pasien</span>
    </div>
  );
}
