/**
 * Sign-in for the Chrome/Edge extension, the way Dataverse REST Builder does it: OAuth implicit flow
 * (v1 endpoint), the public client Microsoft provides for Dataverse tools, redirect https://callbackurl,
 * in the same browser tab.
 *
 * Difference: Dataverse REST Builder takes over ANY tab that reaches https://callbackurl, so our tabs
 * never reach it. A declarativeNetRequest session rule, scoped to the sign-in tab, sends that address
 * to auth.html (the browser keeps the #access_token fragment). auth.html hands the result over through
 * session storage, which lives in memory. No server receives the token.
 *
 * Session storage keys: "flow:<tabId>" = { state, main } while a sign-in runs in that tab,
 * "authResult:<tabId>" = the redirect parameters.
 */
import { getClientId } from "./clientId";

export const EXT_REDIRECT = "https://callbackurl";
const KEY = "dverd.extSession";
const PENDING_KEY = "dverd.extPending";
const RENEW_MS = 5 * 60 * 1000;

const chromeApi = (): any => (globalThis as any).chrome;
const store = () => chromeApi().storage.session;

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

/** Registers a sign-in in this tab and keeps the tab away from https://callbackurl (auth.html instead). */
async function startFlow(tabId: number, state: string, main: boolean): Promise<void> {
  await store().remove([`authResult:${tabId}`, `diag:${tabId}`]);
  await store().set({ [`flow:${tabId}`]: { state, main } });
  await chromeApi().declarativeNetRequest.updateSessionRules({
    removeRuleIds: [tabId],
    addRules: [
      {
        id: tabId,
        priority: 1,
        action: { type: "redirect", redirect: { extensionPath: "/auth.html" } },
        condition: { urlFilter: "|https://callbackurl", resourceTypes: ["main_frame"], tabIds: [tabId] },
      },
    ],
  });
}

async function endFlow(tabId: number): Promise<void> {
  await store().remove([`flow:${tabId}`, `authResult:${tabId}`, `diag:${tabId}`]).catch(() => {});
  await chromeApi().declarativeNetRequest.updateSessionRules({ removeRuleIds: [tabId] }).catch(() => {});
}

/** Waits for the redirect parameters of the sign-in that runs in this tab. */
function waitResult(tabId: number, timeoutMs: number): { promise: Promise<string | undefined>; cancel: () => void } {
  const key = `authResult:${tabId}`;
  let cancel = () => {};
  const promise = new Promise<string | undefined>((resolve) => {
    let done = false;
    const finish = (v?: string) => {
      if (done) return;
      done = true;
      chromeApi().storage.onChanged.removeListener(onChanged);
      clearTimeout(timer);
      resolve(v);
    };
    const onChanged = (changes: any, area: string) => {
      if (area === "session" && changes[key]?.newValue) finish(changes[key].newValue);
    };
    const timer = setTimeout(() => finish(undefined), timeoutMs);
    cancel = () => finish(undefined);
    chromeApi().storage.onChanged.addListener(onChanged);
    store()
      .get(key)
      .then((r: any) => r[key] && finish(r[key]));
  });
  return { promise, cancel };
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

function toToken(url: string, state: string, params: string): ExtToken {
  const r = new URLSearchParams(params);
  if (r.get("state") !== state) throw new Error("The sign-in response did not match the request. Try again.");
  const err = r.get("error");
  if (err) throw new Error(r.get("error_description") ?? err);
  const token = r.get("access_token");
  if (!token) throw new Error("Microsoft did not return an access token.");
  const t: ExtToken = { url, token, exp: Date.now() + Number(r.get("expires_in") ?? 3600) * 1000, user: userOf(token) };
  sessionStorage.setItem(KEY, JSON.stringify(t));
  return t;
}

/** Interactive sign-in in this same tab. The page navigates to Microsoft and comes back with the token. */
export async function extConnect(url: string): Promise<void> {
  const state = crypto.randomUUID();
  const tab = await chromeApi().tabs.getCurrent();
  sessionStorage.setItem(PENDING_KEY, JSON.stringify({ state, url }));
  await startFlow(tab.id, state, true);
  location.href = authorizeUrl(url, state, false);
  await new Promise(() => {}); // the page is navigating away
}

/** Completes a same-tab sign-in when the page comes back from Microsoft. */
export async function extCompleteRedirect(): Promise<{ token?: ExtToken; error?: string } | undefined> {
  const raw = sessionStorage.getItem(PENDING_KEY);
  if (!raw) return undefined;
  sessionStorage.removeItem(PENDING_KEY);
  const pending = JSON.parse(raw) as { state: string; url: string };
  const tab = await chromeApi().tabs.getCurrent();
  const params = await waitResult(tab.id, 5_000).promise;
  const diagKey = `diag:${tab.id}`;
  const { [diagKey]: diag = [] } = await store().get(diagKey);
  await endFlow(tab.id);
  if (!params) {
    // Which steps happened, without the token, so a failure can be reported.
    const steps = (diag as string[]).length ? (diag as string[]).join("; ") : "no step captured";
    return { error: `The sign-in did not complete. Try again. (Details: ${steps}.)` };
  }
  try {
    return { token: toToken(pending.url, pending.state, params) };
  } catch (e: any) {
    return { error: e.message };
  }
}

/**
 * Token renewal without leaving the diagram: a hidden tab (SSO, no prompt) or, if Microsoft
 * needs the user, a small sign-in window. Both close themselves.
 */
async function renew(url: string, silent: boolean, hint?: string): Promise<ExtToken> {
  const c = chromeApi();
  const state = crypto.randomUUID();
  // Open a blank tab first so the rule is in place before the sign-in starts.
  const tabId: number | undefined = silent
    ? (await c.tabs.create({ url: "about:blank", active: false })).id
    : (await c.windows.create({ url: "about:blank", type: "popup", width: 520, height: 720 })).tabs?.[0]?.id;
  if (tabId == null) throw new Error("Could not open the sign-in window.");
  const wait = waitResult(tabId, silent ? 20_000 : 10 * 60_000);
  const onRemoved = (id: number) => id === tabId && wait.cancel();
  c.tabs.onRemoved.addListener(onRemoved);
  try {
    await startFlow(tabId, state, false);
    await c.tabs.update(tabId, { url: authorizeUrl(url, state, silent, hint) });
    const params = await wait.promise;
    if (!params) throw new Error("Sign-in was cancelled or timed out.");
    return toToken(url, state, params);
  } finally {
    c.tabs.onRemoved.removeListener(onRemoved);
    await endFlow(tabId);
    c.tabs.remove(tabId).catch(() => {});
  }
}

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
    pending ??= renew(cur.url, true, cur.user || undefined)
      .catch(() => renew(cur.url, false, cur.user || undefined))
      .finally(() => (pending = null));
    cur = await pending;
    return cur.token;
  };
}

export function extDisconnect(): void {
  sessionStorage.removeItem(KEY);
}
