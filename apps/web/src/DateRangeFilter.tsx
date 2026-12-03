import { useEffect, useId, useState } from "react";
import { CalendarDays, RotateCcw } from "lucide-react";
import { Field } from "./ui";
import "./date-range-filter.css";

export type DateRange = { from: string; to: string };

// Use calendar dates on the device, keeping dates intact across UTC offsets.
function calendarDate(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function periodOptions() {
  const today = new Date();
  const back = (days: number) =>
    calendarDate(
      new Date(today.getFullYear(), today.getMonth(), today.getDate() - days),
    );
  const to = calendarDate(today);
  return [
    { key: "all", label: "Semua tanggal", from: "", to: "" },
    { key: "today", label: "Hari ini", from: to, to },
    { key: "yesterday", label: "Kemarin", from: back(1), to: back(1) },
    { key: "week", label: "7 hari terakhir", from: back(6), to },
    { key: "month", label: "30 hari terakhir", from: back(29), to },
    {
      key: "this-month",
      label: "Bulan ini",
      from: calendarDate(new Date(today.getFullYear(), today.getMonth(), 1)),
      to,
    },
  ];
}

function displayDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(0);
  date.setFullYear(year, month - 1, day);
  return date.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function describeRange({ from, to }: DateRange) {
  if (!from && !to) return "Menampilkan semua tanggal";
  if (from === to) return displayDate(from);
  if (!to) return "Sejak " + displayDate(from);
  if (!from) return "Sampai " + displayDate(to);
  return `${displayDate(from)} – ${displayDate(to)}`;
}

export function DateRangeFilter({
  value,
  onChange,
  title = "Tanggal pemeriksaan",
  fromLabel = "Pemeriksaan dari tanggal",
  toLabel = "Pemeriksaan sampai tanggal",
}: {
  value: DateRange;
  onChange: (range: DateRange) => void;
  title?: string;
  fromLabel?: string;
  toLabel?: string;
}) {
  const { from, to } = value;
  const [mode, setMode] = useState(
    () =>
      periodOptions().find((option) => option.from === from && option.to === to)
        ?.key ?? "custom",
  );
  const [draft, setDraft] = useState(value);
  const errorId = useId();
  useEffect(() => setDraft({ from, to }), [from, to]);
  const options = periodOptions();
  const selected = options.find((option) => option.key === mode);
  const custom =
    mode === "custom" ||
    !selected ||
    selected.from !== from ||
    selected.to !== to;
  const invalid = Boolean(draft.from && draft.to && draft.from > draft.to);
  const changed = draft.from !== from || draft.to !== to;
  const clear = () => {
    setMode("all");
    setDraft({ from: "", to: "" });
    onChange({ from: "", to: "" });
  };
  return (
    <section className="date-range-filter" aria-label={title}>
      <div className="date-range-top">
        <div className="date-range-heading">
          <span className="date-range-icon">
            <CalendarDays size={20} aria-hidden="true" />
          </span>
          <div>
            <h3>{title}</h3>
            <p role="status" aria-live="polite">
              {describeRange(value)}
            </p>
          </div>
        </div>
        <div className="date-range-controls">
          <Field label="Periode">
            <select
              value={custom ? "custom" : selected!.key}
              onChange={(event) => {
                if (event.target.value === "custom") {
                  setMode("custom");
                  setDraft(value);
                  return;
                }
                const option = periodOptions().find(
                  (item) => item.key === event.target.value,
                )!;
                setMode(option.key);
                onChange({ from: option.from, to: option.to });
              }}
            >
              {options.map((option) => (
                <option key={option.key} value={option.key}>
                  {option.label}
                </option>
              ))}
              <option value="custom">Pilih tanggal sendiri</option>
            </select>
          </Field>
          {(from || to || custom) && (
            <button type="button" className="date-range-clear" onClick={clear}>
              <RotateCcw size={16} aria-hidden="true" /> Hapus tanggal
            </button>
          )}
        </div>
      </div>
      {custom && (
        <div className="date-range-custom">
          <div className="date-range-fields">
            <Field label={fromLabel}>
              <input
                type="date"
                value={draft.from}
                max={draft.to || undefined}
                aria-invalid={invalid || undefined}
                aria-errormessage={invalid ? errorId : undefined}
                onChange={(event) =>
                  setDraft({ ...draft, from: event.target.value })
                }
              />
            </Field>
            <span className="date-range-separator" aria-hidden="true">
              —
            </span>
            <Field label={toLabel}>
              <input
                type="date"
                value={draft.to}
                min={draft.from || undefined}
                aria-invalid={invalid || undefined}
                aria-errormessage={invalid ? errorId : undefined}
                onChange={(event) =>
                  setDraft({ ...draft, to: event.target.value })
                }
              />
            </Field>
            <button
              type="button"
              className="primary"
              disabled={!changed || invalid}
              onClick={() => {
                if (!invalid) onChange(draft);
              }}
            >
              Terapkan tanggal
            </button>
          </div>
          {invalid ? (
            <p className="date-range-error" id={errorId} role="alert">
              Tanggal akhir harus sama atau setelah tanggal awal.
            </p>
          ) : (
            <p className="date-range-hint">
              {changed
                ? "Tanggal belum diterapkan. Pilih Terapkan tanggal untuk memperbarui hasil."
                : "Rentang termasuk tanggal awal dan akhir. Salah satu tanggal boleh dikosongkan."}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
