import { useState } from "react";
import { ArrowRight, Search, type LucideIcon } from "lucide-react";
import { Empty, Modal } from "./ui";

export function MenuSearch({
  items,
  close,
  choose,
}: {
  items: readonly (readonly [string, string, LucideIcon])[];
  close: () => void;
  choose: (page: string) => void;
}) {
  const [query, setQuery] = useState("");
  const results = items.filter(([, label]) =>
    label
      .toLocaleLowerCase("id")
      .includes(query.trim().toLocaleLowerCase("id")),
  );
  return (
    <Modal title="Cari menu" close={close} initialFocus="input">
      <div className="menu-search">
        <label className="search-box">
          <Search size={20} aria-hidden="true" />
          <input
            aria-label="Nama menu"
            placeholder="Cari pasien, verifikasi, master data…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && results.length) {
                event.preventDefault();
                choose(results[0][0]);
              }
              if (event.key === "ArrowDown") {
                event.preventDefault();
                event.currentTarget
                  .closest(".menu-search")
                  ?.querySelector<HTMLButtonElement>(".menu-search-result")
                  ?.focus();
              }
            }}
          />
        </label>
        <p className="menu-search-hint">
          Ketik nama menu, lalu pilih atau tekan Enter. Esc untuk menutup.
        </p>
        <div className="menu-search-results" aria-label="Hasil pencarian menu">
          {results.map(([page, label, Icon]) => (
            <button
              className="menu-search-result"
              key={page}
              onClick={() => choose(page)}
            >
              <Icon size={20} aria-hidden="true" />
              <span>{label}</span>
              <ArrowRight size={16} aria-hidden="true" />
            </button>
          ))}
          {!results.length && (
            <Empty title="Menu tidak ditemukan">
              Coba nama menu yang lain.
            </Empty>
          )}
        </div>
      </div>
    </Modal>
  );
}
