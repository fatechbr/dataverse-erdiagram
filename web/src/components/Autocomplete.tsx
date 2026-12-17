import { useEffect, useMemo, useRef, useState } from "react";
import { Search } from "lucide-react";

export interface AutoItem {
  key: string;
  primary: string;
  secondary?: string;
  badge?: string;
  /** text used for searching */
  search: string;
}

export function Autocomplete({
  items,
  placeholder,
  onPick,
  disabled,
  keepOpen,
}: {
  items: AutoItem[];
  placeholder: string;
  onPick: (item: AutoItem) => void;
  disabled?: boolean;
  keepOpen?: boolean;
}) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [idx, setIdx] = useState(0);
  const ref = useRef<HTMLDivElement>(null);

  const results = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return items.slice(0, 60);
    const words = term.split(/\s+/);
    const scored: [number, AutoItem][] = [];
    for (const it of items) {
      const s = it.search.toLowerCase();
      if (!words.every((w) => s.includes(w))) continue;
      const score = s.startsWith(term) ? 0 : it.key.toLowerCase().includes(term) ? 1 : 2;
      scored.push([score, it]);
    }
    return scored.sort((a, b) => a[0] - b[0]).slice(0, 60).map((x) => x[1]);
  }, [q, items]);

  useEffect(() => setIdx(0), [q]);
  useEffect(() => {
    const h = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);

  const pick = (it: AutoItem) => {
    onPick(it);
    setQ("");
    if (!keepOpen) setOpen(false);
  };

  return (
    <div ref={ref} className="relative">
      <div className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-500/30">
        <Search size={14} className="text-slate-500" />
        <input
          disabled={disabled}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setIdx((i) => Math.min(i + 1, results.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setIdx((i) => Math.max(i - 1, 0));
            } else if (e.key === "Enter" && results[idx]) {
              e.preventDefault();
              pick(results[idx]);
            } else if (e.key === "Escape") setOpen(false);
          }}
          placeholder={placeholder}
          className="w-full bg-transparent text-slate-100 outline-none placeholder:text-slate-500"
        />
      </div>
      {open && !disabled && (
        <div className="absolute z-50 mt-1 max-h-80 w-full overflow-auto rounded-lg border border-slate-700 bg-slate-900 shadow-2xl shadow-black/60">
          {results.length === 0 && <div className="px-3 py-3 text-slate-500">Nothing found</div>}
          {results.map((it, i) => (
            <button
              key={it.key}
              onMouseEnter={() => setIdx(i)}
              onClick={() => pick(it)}
              className={`flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left ${i === idx ? "bg-indigo-600/25" : ""}`}
            >
              <span className="min-w-0">
                <span className="block truncate text-slate-100">{it.primary}</span>
                {it.secondary && <span className="mono block truncate text-[11px] text-slate-500">{it.secondary}</span>}
              </span>
              {it.badge && <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">{it.badge}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
