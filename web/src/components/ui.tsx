import type React from "react";
import { X } from "lucide-react";

export function Modal({ title, onClose, children, wide, narrow }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean; narrow?: boolean }) {
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-6" onMouseDown={onClose}>
      <div
        className={`flex max-h-[85vh] w-full flex-col rounded-2xl border border-slate-700 bg-surface2 shadow-2xl ${wide ? "max-w-4xl" : narrow ? "max-w-sm" : "max-w-xl"}`}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3">
          <h3 className="text-sm font-semibold text-strong">{title}</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-strong">
            <X size={16} />
          </button>
        </div>
        <div className="overflow-auto p-5">{children}</div>
      </div>
    </div>
  );
}

export function Btn({ children, onClick, disabled, title, primary }: { children: React.ReactNode; onClick?: () => void; disabled?: boolean; title?: string; primary?: boolean }) {
  return (
    <button
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-[12px] font-medium transition disabled:opacity-40 ${
        primary ? "bg-indigo-600 text-white hover:bg-indigo-500" : "border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800"
      }`}
    >
      {children}
    </button>
  );
}

export function Check({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-slate-300">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="accent-indigo-500" />
      {label}
    </label>
  );
}

