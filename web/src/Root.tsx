import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import App from "./App";
import { Landing } from "./components/Landing";
import { connect, disconnect, initAuth, tokenProvider } from "./lib/auth";
import { isExtension } from "./lib/clientId";
import { extCompleteRedirect, extConnect, extDisconnect, extRestore, extTokenProvider, type ExtToken } from "./lib/extAuth";
import { endBrowserSession, startBrowserSession, type Mode } from "./lib/session";

const MODE_KEY = "dverd.mode";

type Phase = { name: "loading" } | { name: "landing"; error?: string } | { name: "app"; mode: Mode; user?: string; url?: string };

const extPhase = (t: ExtToken): Phase => {
  const s = startBrowserSession({ url: t.url, userName: t.user, getToken: extTokenProvider(t) });
  return { name: "app", mode: "browser", user: s.userName, url: s.url };
};

/** Decides between the landing page (sign-in) and the diagram app. */
export default function Root() {
  const ext = isExtension();
  const [phase, setPhase] = useState<Phase>({ name: "loading" });

  useEffect(() => {
    if (ext) {
      // Returning from the Microsoft sign-in in this tab, or a reload of a signed-in tab.
      extCompleteRedirect()
        .then((back) => {
          if (back?.error) return setPhase({ name: "landing", error: back.error });
          const t = back?.token ?? extRestore();
          setPhase(t ? extPhase(t) : { name: "landing" });
        })
        .catch((e) => setPhase({ name: "landing", error: String(e?.message ?? e) }));
      return;
    }
    if (sessionStorage.getItem(MODE_KEY) === "server") {
      setPhase({ name: "app", mode: "server" });
      return;
    }
    initAuth()
      .then(({ session, error }) => {
        if (session) {
          const s = startBrowserSession({ url: session.url, userName: session.account.username, getToken: tokenProvider(session) });
          setPhase({ name: "app", mode: "browser", user: s.userName, url: s.url });
        } else setPhase({ name: "landing", error });
      })
      .catch((e) => setPhase({ name: "landing", error: String(e?.message ?? e) }));
  }, [ext]);

  if (phase.name === "loading") {
    return (
      <div className="grid h-full place-items-center bg-[#08060f] text-white/60">
        <Loader2 className="animate-spin" />
      </div>
    );
  }

  if (phase.name === "landing") {
    return (
      <Landing
        error={phase.error}
        extension={ext}
        onConnect={async (url) => {
          // Both navigate this tab to Microsoft and come back with the token.
          if (ext) await extConnect(url);
          else await connect(url);
        }}
        onAdvanced={
          ext
            ? undefined
            : () => {
                sessionStorage.setItem(MODE_KEY, "server");
                setPhase({ name: "app", mode: "server" });
              }
        }
      />
    );
  }

  return (
    <App
      mode={phase.mode}
      user={phase.user}
      orgUrl={phase.url}
      onDisconnect={async () => {
        sessionStorage.removeItem(MODE_KEY);
        endBrowserSession();
        if (ext) extDisconnect();
        else await disconnect();
        setPhase({ name: "landing" });
      }}
    />
  );
}
