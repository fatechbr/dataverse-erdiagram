import { useState } from "react";
import { CheckCircle2, Loader2, Pencil, Plus, Trash2, XCircle } from "lucide-react";
import type { EnvironmentInfo, EnvironmentInput } from "../../../shared/types";
import { api } from "../api";
import { Btn, Check, Modal } from "./ui";

const empty: EnvironmentInput = {
  name: "",
  url: "https://",
  tenantId: "",
  clientId: "",
  clientSecret: "",
  isProduction: false,
  isManaged: false,
};

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] font-medium text-slate-400">{label}</span>
      {children}
      {hint && <span className="mt-0.5 block text-[10.5px] text-slate-500">{hint}</span>}
    </label>
  );
}

const inputCls =
  "w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-100 outline-none placeholder:text-slate-600 focus:border-indigo-500";

export function EnvManager({
  envs,
  onChanged,
  onClose,
  confirmAsk,
}: {
  envs: EnvironmentInfo[];
  /** Reloads the list in the app. `select` = environment to select afterwards. */
  onChanged: (select?: string) => Promise<void> | void;
  onClose: () => void;
  confirmAsk: (o: { title: string; message: string; confirmLabel?: string; danger?: boolean }) => Promise<boolean>;
}) {
  const [editing, setEditing] = useState<EnvironmentInfo | "new" | null>(null);
  const [form, setForm] = useState<EnvironmentInput>(empty);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [test, setTest] = useState<{ ok: boolean; text: string } | null>(null);

  const startEdit = (e: EnvironmentInfo | "new") => {
    setErr(null);
    setTest(null);
    setEditing(e);
    setForm(
      e === "new"
        ? empty
        : { name: e.name, url: e.url, tenantId: e.tenantId ?? "", clientId: e.clientId ?? "", clientSecret: "", isProduction: e.isProduction, isManaged: e.isManaged },
    );
  };

  const set = <K extends keyof EnvironmentInput>(k: K, v: EnvironmentInput[K]) => setForm((f) => ({ ...f, [k]: v }));

  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      if (editing === "new") await api.createEnvironment(form);
      else if (editing) await api.updateEnvironment(editing.name, form);
      await onChanged(form.name.trim());
      setEditing(null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const runTest = async () => {
    setBusy(true);
    setTest(null);
    setErr(null);
    try {
      const r = await api.testEnvironment({ ...form, existingName: editing && editing !== "new" ? editing.name : undefined });
      setTest(r.ok ? { ok: true, text: "Connection OK: authenticated and read the Web API." } : { ok: false, text: r.error ?? "Failed" });
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (e: EnvironmentInfo) => {
    const ok = await confirmAsk({
      title: "Delete environment",
      message: `Delete "${e.name}"? Its credentials will be removed from config.json. Saved diagrams still open, but can no longer be re-synced.`,
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok) return;
    try {
      await api.deleteEnvironment(e.name);
      await onChanged();
    } catch (x) {
      setErr(x instanceof Error ? x.message : String(x));
    }
  };

  // ---------- form ----------
  if (editing) {
    const isNew = editing === "new";
    return (
      <Modal title={isNew ? "New environment" : `Edit environment: ${editing.name}`} onClose={onClose}>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Name" hint="Shown on the buttons (e.g. dev, client-a-prd)">
              <input className={inputCls} value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="dev" autoFocus />
            </Field>
            <Field label="Environment URL">
              <input className={`${inputCls} mono`} value={form.url} onChange={(e) => set("url", e.target.value)} placeholder="https://org.crm2.dynamics.com" />
            </Field>
          </div>
          <Field label="Tenant ID">
            <input className={`${inputCls} mono`} value={form.tenantId} onChange={(e) => set("tenantId", e.target.value)} placeholder="00000000-0000-0000-0000-000000000000" />
          </Field>
          <Field label="Client ID (App Registration)">
            <input className={`${inputCls} mono`} value={form.clientId} onChange={(e) => set("clientId", e.target.value)} placeholder="00000000-0000-0000-0000-000000000000" />
          </Field>
          <Field
            label="Client Secret"
            hint={isNew ? "Stored only on the server (config.json) and never sent back to the browser." : "Leave blank to keep the current secret."}
          >
            <input
              type="password"
              autoComplete="new-password"
              className={`${inputCls} mono`}
              value={form.clientSecret}
              onChange={(e) => set("clientSecret", e.target.value)}
              placeholder={isNew ? "" : "•••••••• (kept)"}
            />
          </Field>
          <div className="flex gap-6">
            <Check checked={form.isProduction} onChange={(v) => set("isProduction", v)} label="Production (highlighted in red)" />
            <Check checked={form.isManaged} onChange={(v) => set("isManaged", v)} label="Managed environment" />
          </div>

          {test && (
            <div className={`flex items-start gap-2 rounded-lg border px-3 py-2 ${test.ok ? "border-emerald-700 bg-emerald-950/40 text-emerald-200" : "border-rose-800 bg-rose-950/40 text-rose-200"}`}>
              {test.ok ? <CheckCircle2 size={15} className="mt-0.5 shrink-0" /> : <XCircle size={15} className="mt-0.5 shrink-0" />}
              <span className="break-words text-[12px]">{test.text}</span>
            </div>
          )}
          {err && <div className="rounded-lg border border-amber-800 bg-amber-950/40 px-3 py-2 text-amber-200">{err}</div>}

          <div className="flex items-center justify-between pt-1">
            <Btn onClick={runTest} disabled={busy}>
              {busy ? <Loader2 size={14} className="animate-spin" /> : null} Test connection
            </Btn>
            <div className="flex gap-2">
              <Btn onClick={() => setEditing(null)} disabled={busy}>
                Back
              </Btn>
              <Btn primary onClick={save} disabled={busy}>
                Save
              </Btn>
            </div>
          </div>
        </div>
      </Modal>
    );
  }

  // ---------- list ----------
  return (
    <Modal title="Environments" onClose={onClose}>
      <div className="space-y-2">
        {envs.map((e) => (
          <div key={e.name} className="flex items-center gap-3 rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="truncate font-medium text-slate-100">{e.name}</span>
                {e.isProduction && <span className="rounded bg-rose-600/25 px-1.5 text-[9px] font-bold uppercase text-rose-300">prod</span>}
                {e.isManaged && <span className="rounded bg-slate-700/60 px-1.5 text-[9px] uppercase text-slate-300">managed</span>}
              </div>
              <div className="mono truncate text-[11px] text-slate-500">{e.url}</div>
            </div>
            <button title="Edit" onClick={() => startEdit(e)} className="text-slate-400 hover:text-strong">
              <Pencil size={15} />
            </button>
            <button title="Delete" onClick={() => remove(e)} className="text-slate-600 hover:text-rose-400">
              <Trash2 size={15} />
            </button>
          </div>
        ))}
        {!envs.length && <div className="rounded-lg border border-dashed border-slate-700 px-4 py-6 text-center text-slate-400">No environments configured. Create the first one to get started.</div>}
        {err && <div className="rounded-lg border border-amber-800 bg-amber-950/40 px-3 py-2 text-amber-200">{err}</div>}
        <div className="pt-2">
          <Btn primary onClick={() => startEdit("new")}>
            <Plus size={14} /> New environment
          </Btn>
        </div>
      </div>
    </Modal>
  );
}
