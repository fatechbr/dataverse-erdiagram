/**
 * Sign-in for the Chrome/Edge extension, the same way Dataverse REST Builder does it:
 * OAuth implicit flow against the v1 endpoint with redirect_uri=https://callbackurl.
 * The extension watches the sign-in tab, reads the token from the URL fragment of the
 * (never loaded) callback page and closes the tab. No server receives the token.
 */
import { getClientId } from "./clientId";

export const EXT_REDIRECT = "https://callbackurl";
const KEY = "dverd.extSession";
const RENEW_MS = 5 * 60 * 1000;

const chromeApi = (): any => (globalThis as any).chrome;

export interface ExtToken {
  url: string;
  token: string;
  exp: number;
  user: string;
}

function authorizeUrl(url: string, state: string, silent: boolean, hint?: string): string {
  const p = new URLSearchParams({
    resource: `${url}/`,
    client_id: getClientId(),
    redirect_uri: EXT_REDIRECT,
    response_type: "token",
    state,
    prompt: silent ? "none" : "select_account",
  });
  if (hint) p.set("login_hint", hint);
  return `https://login.microsoftonline.com/common/oauth2/authorize?${p}`;
}

/** Opens the sign-in page and resolves with the parameters of the callback URL. */
function runFlow(authUrl: string, state: string, silent: boolean): Promise<URLSearchParams> {
  const c = chromeApi();
  return new Promise((resolve, reject) => {
    let tabId: number | undefined;
    let done = false;
    const finish = (fn: () => void) => {
      if (done) return;
      done = true;
      c.tabs.onUpdated.removeListener(onUpdated);
      c.tabs.onRemoved.removeListener(onRemoved);
      clearTimeout(timer);
      if (tabId != null) c.tabs.remove(tabId).catch(() => {});
      fn();
    };
    const onUpdated = (id: number, info: { url?: string }, tab?: { url?: string }) => {
      if (id !== tabId) return;
      const u = info.url ?? tab?.url;
      if (!u || !u.startsWith(EXT_REDIRECT)) return;
      const params = new URLSearchParams(u.includes("#") ? u.slice(u.indexOf("#") + 1) : u.slice(u.indexOf("?") + 1));
      if (params.get("state") !== state) return finish(() => reject(new Error("The sign-in response did not match the request. Try again.")));
      finish(() => resolve(params));
    };
    const onRemoved = (id: number) => {
      if (id !== tabId) return;
      tabId = undefined;
      finish(() => reject(new Error("Sign-in was cancelled.")));
    };
    c.tabs.onUpdated.addListener(onUpdated);
    c.tabs.onRemoved.addListener(onRemoved);
    const timer = setTimeout(() => finish(() => reject(new Error("Sign-in timed out."))), silent ? 20_000 : 10 * 60_000);
    const opened: Promise<number | undefined> = silent
      ? c.tabs.create({ url: authUrl, active: false }).then((t: any) => t.id)
      : c.windows.create({ url: authUrl, type: "popup", width: 520, height: 720 }).then((w: any) => w.tabs?.[0]?.id);
    opened.then(
      (id) => {
        if (done && id != null) c.tabs.remove(id).catch(() => {});
        else tabId = id;
      },
      (e: any) => finish(() => reject(e)),
    );
  });
}

function userOf(token: string): string {
  try {
    const b64 = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const p = JSON.parse(decodeURIComponent(escape(atob(b64))));
    return p.upn ?? p.unique_name ?? p.preferred_username ?? p.email ?? "";
  } catch {
    return "";
  }
}

async function acquire(url: string, silent: boolean, hint?: string): Promise<ExtToken> {
  const state = crypto.randomUUID();
  const r = await runFlow(authorizeUrl(url, state, silent, hint), state, silent);
  const err = r.get("error");
  if (err) throw new Error(r.get("error_description") ?? err);
  const token = r.get("access_token");
  if (!token) throw new Error("Microsoft did not return an access token.");
  const t: ExtToken = { url, token, exp: Date.now() + Number(r.get("expires_in") ?? 3600) * 1000, user: userOf(token) };
  sessionStorage.setItem(KEY, JSON.stringify(t));
  return t;
}

/** Interactive sign-in (popup window). */
export const extConnect = (url: string) => acquire(url, false);

/** Session of this tab, if any (survives a page reload, not closing the tab). */
export function extRestore(): ExtToken | undefined {
  try {
    const t = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as ExtToken | null;
    return t?.url && t.token ? t : undefined;
  } catch {
    return undefined;
  }
}

/** Valid token on demand: renews silently (SSO) before it expires, or asks again if that fails. */
export function extTokenProvider(initial: ExtToken): () => Promise<string> {
  let cur = initial;
  let pending: Promise<ExtToken> | null = null;
  return async () => {
    if (cur.exp > Date.now() + RENEW_MS) return cur.token;
    pending ??= acquire(cur.url, true, cur.user || undefined)
      .catch(() => acquire(cur.url, false, cur.user || undefined))
      .finally(() => (pending = null));
    cur = await pending;
    return cur.token;
  };
}

export function extDisconnect(): void {
  sessionStorage.removeItem(KEY);
}
