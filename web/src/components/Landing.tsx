import { useState } from "react";
import { ArrowRight, ChevronDown, FileDown, GitFork, Loader2, Lock, Search, ShieldCheck, Terminal } from "lucide-react";
import { normalizeOrgUrl } from "../lib/auth";
import { customClientId, defaultClientId, setClientId } from "../lib/clientId";
import { EXT_REDIRECT } from "../lib/extAuth";

const LAST_URL_KEY = "dverd.lastUrl";

const FEATURES = [
  { icon: Search, title: "Find tables fast", text: "Autocomplete across every table, or load a whole solution in one click." },
  { icon: GitFork, title: "Follow the relationships", text: "Lookups, polymorphic targets, 1:N, N:1 and N:N, with the choices behind each column." },
  { icon: FileDown, title: "Share the result", text: "Save diagrams as files, export Mermaid, Markdown or PNG, and re-sync when the model changes." },
];

/** Pre-dashboard screen: shows the product and starts the Microsoft sign-in. Always dark, independent of the app theme. */
export function Landing({
  error,
  extension,
  onConnect,
  onAdvanced,
}: {
  error?: string;
  /** Running as the Chrome/Edge extension (popup sign-in instead of a page redirect). */
  extension: boolean;
  onConnect: (url: string) => Promise<void>;
  /** Local server mode (website only). */
  onAdvanced?: () => void;
}) {
  const [url, setUrl] = useState(() => localStorage.getItem(LAST_URL_KEY) ?? "");
  const [msg, setMsg] = useState<string | undefined>(error);
  const [busy, setBusy] = useState(false);
  const [clientId, setClientIdInput] = useState(customClientId);
  const [advanced, setAdvanced] = useState(() => !!customClientId());

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(undefined);
    let org: string;
    try {
      org = normalizeOrgUrl(url);
    } catch (err: any) {
      setMsg(err.message);
      return;
    }
    try {
      setClientId(clientId);
    } catch (err: any) {
      setAdvanced(true);
      setMsg(err.message);
      return;
    }
    localStorage.setItem(LAST_URL_KEY, org);
    setBusy(true);
    try {
      await onConnect(org);
    } catch (err: any) {
      setMsg(String(err?.errorMessage ?? err?.message ?? err));
      setBusy(false);
    }
  };

  return (
    <div className="relative flex min-h-full flex-col overflow-hidden bg-[#08060f] text-white">
      <div className="pointer-events-none absolute -left-40 -top-40 h-[560px] w-[560px] rounded-full bg-violet-600/30 blur-[140px]" />
      <div className="pointer-events-none absolute -bottom-52 -right-32 h-[620px] w-[620px] rounded-full bg-indigo-500/25 blur-[150px]" />
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.07]"
        style={{ backgroundImage: "radial-gradient(#fff 1px, transparent 1px)", backgroundSize: "26px 26px" }}
      />

      <main className="relative z-10 mx-auto grid w-full max-w-6xl flex-1 items-center gap-12 px-8 py-14 lg:grid-cols-[1.1fr_0.9fr]">
        <section>
          <img src="/icon.png" alt="" className="h-20 w-20 rounded-2xl shadow-2xl shadow-violet-900/50" />
          <h1 className="mt-7 text-[44px] font-bold leading-[1.05] tracking-tight">
            See your Dataverse model <span className="bg-gradient-to-r from-violet-400 to-indigo-300 bg-clip-text text-transparent">at a glance</span>
          </h1>
          <p className="mt-4 max-w-xl text-[16px] leading-relaxed text-white/70">
            Build entity-relationship diagrams from the live metadata of your environment. Pick tables or a solution, follow the lookups, and keep the diagram in sync.
          </p>

          <ul className="mt-9 grid gap-3.5">
            {FEATURES.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex items-start gap-3.5">
                <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-white/10 bg-white/5 text-violet-300">
                  <Icon size={17} />
                </span>
                <span>
                  <span className="block text-[14px] font-semibold">{title}</span>
                  <span className="block text-[13px] text-white/60">{text}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section>
          <form onSubmit={submit} className="rounded-3xl border border-white/10 bg-white/[0.04] p-7 shadow-2xl shadow-black/40 backdrop-blur">
            <h2 className="text-[20px] font-semibold">Connect to your environment</h2>
            <p className="mt-1 text-[13px] text-white/60">Sign in with your Microsoft work account. Your own Dataverse permissions apply.</p>

            <label className="mt-6 block text-[12px] font-medium uppercase tracking-wide text-white/60" htmlFor="org-url">
              Environment URL
            </label>
            <input
              id="org-url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://yourorg.crm.dynamics.com"
              autoFocus
              spellCheck={false}
              className="mono mt-2 w-full rounded-xl border border-white/15 bg-black/40 px-4 py-3 text-[14px] text-white outline-none placeholder:text-white/30 focus:border-violet-400"
            />

            {msg && <div className="mt-3 rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-[12.5px] text-rose-200">{msg}</div>}

            <button
              type="submit"
              disabled={busy}
              className="mt-5 flex w-full items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 px-6 py-4 text-[16px] font-semibold shadow-lg shadow-violet-900/40 transition hover:from-violet-500 hover:to-indigo-500 disabled:opacity-60"
            >
              {busy ? <Loader2 size={19} className="animate-spin" /> : <ArrowRight size={19} />}
              {busy ? (extension ? "Waiting for Microsoft sign-in…" : "Redirecting to Microsoft…") : "Connect and get token"}
            </button>

            <div className="mt-5 grid gap-2 text-[12px] text-white/55">
              <div className="flex items-start gap-2">
                <Lock size={14} className="mt-0.5 shrink-0" />
                <span>The token stays in this browser tab. No server stores it, and closing the tab ends the session.</span>
              </div>
              <div className="flex items-start gap-2">
                <ShieldCheck size={14} className="mt-0.5 shrink-0" />
                <span>Read-only: the app only reads table metadata and solutions.</span>
              </div>
            </div>

            <div className="mt-5 border-t border-white/10 pt-4">
              <button
                type="button"
                onClick={() => setAdvanced((a) => !a)}
                className="flex items-center gap-1.5 text-[12px] text-white/55 hover:text-white/85"
              >
                <ChevronDown size={14} className={`transition-transform ${advanced ? "" : "-rotate-90"}`} /> Advanced
              </button>
              {advanced && (
                <div className="mt-3">
                  <label className="block text-[12px] font-medium uppercase tracking-wide text-white/60" htmlFor="client-id">
                    Client ID (optional)
                  </label>
                  <input
                    id="client-id"
                    value={clientId}
                    onChange={(e) => setClientIdInput(e.target.value)}
                    placeholder={defaultClientId()}
                    spellCheck={false}
                    className="mono mt-2 w-full rounded-xl border border-white/15 bg-black/40 px-4 py-2.5 text-[13px] text-white outline-none placeholder:text-white/30 focus:border-violet-400"
                  />
                  <p className="mt-2 text-[11.5px] leading-relaxed text-white/45">
                    Leave blank to use the default. To use an app registration your organization already approved, paste its client ID.
                    {extension
                      ? ` It must allow the redirect URI ${EXT_REDIRECT} (public client).`
                      : ` It needs a single-page application redirect URI for ${location.origin}/ and the Dynamics CRM user_impersonation permission.`}
                  </p>
                  {onAdvanced && (
                    <button type="button" onClick={onAdvanced} className="mt-3 flex items-center gap-1.5 text-[12px] text-white/55 hover:text-white/85">
                      <Terminal size={13} /> Use the local server and its config.json instead
                    </button>
                  )}
                </div>
              )}
            </div>
          </form>
        </section>
      </main>

      <footer className="relative z-10 px-8 pb-6 text-center text-[11.5px] text-white/40">
        Open source (MIT) by{" "}
        <a className="underline hover:text-white/70" href="https://github.com/fatechbr" target="_blank" rel="noreferrer">
          fatechbr
        </a>{" "}
        ·{" "}
        <a className="underline hover:text-white/70" href="https://www.linkedin.com/in/fatechbr/" target="_blank" rel="noreferrer">
          LinkedIn
        </a>
        . Not affiliated with or endorsed by Microsoft. Dataverse is a trademark of Microsoft.
      </footer>
    </div>
  );
}
