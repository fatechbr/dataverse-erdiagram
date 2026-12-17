import { InteractionRequiredAuthError, PublicClientApplication, type AccountInfo } from "@azure/msal-browser";

import { getClientId } from "./clientId";

/**
 * Website sign-in with MSAL (auth code + PKCE). Needs an app registration with a SPA redirect URI
 * for this origin and the delegated Dynamics CRM / user_impersonation permission. No secret.
 */

const ORG_KEY = "dverd.orgUrl";

let msal: { clientId: string; app: PublicClientApplication } | undefined;

async function instance(): Promise<PublicClientApplication> {
  const clientId = getClientId();
  if (msal?.clientId !== clientId) {
    const app = new PublicClientApplication({
      auth: {
        clientId,
        authority: "https://login.microsoftonline.com/organizations",
        redirectUri: window.location.origin + "/",
      },
      // Tokens live in this tab only: closing it signs the user out of the app.
      cache: { cacheLocation: "sessionStorage" },
    });
    await app.initialize();
    msal = { clientId, app };
  }
  return msal.app;
}

/** Accepts "contoso.crm.dynamics.com" or a full URL and returns the https origin. */
export function normalizeOrgUrl(input: string): string {
  const raw = input.trim();
  if (!raw) throw new Error("Enter your environment URL.");
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    throw new Error("That does not look like a URL. Example: https://yourorg.crm.dynamics.com");
  }
  if (u.protocol !== "https:") throw new Error("The environment URL must use https.");
  if (!u.hostname.includes(".")) throw new Error("Enter the full host name, e.g. yourorg.crm.dynamics.com");
  return u.origin;
}

const scopesFor = (url: string) => [`${url}/user_impersonation`];

export interface AuthSession {
  url: string;
  account: AccountInfo;
}

/** Completes a pending redirect login, or restores the session of this tab. */
export async function initAuth(): Promise<{ session?: AuthSession; error?: string }> {
  const app = await instance();
  let error: string | undefined;
  try {
    const result = await app.handleRedirectPromise();
    if (result?.account) app.setActiveAccount(result.account);
  } catch (e: any) {
    error = String(e?.errorMessage ?? e?.message ?? e);
  }
  const account = app.getActiveAccount() ?? app.getAllAccounts()[0];
  const url = sessionStorage.getItem(ORG_KEY);
  if (account && url) {
    app.setActiveAccount(account);
    return { session: { url, account }, error };
  }
  return { error };
}

/** Starts the Microsoft sign-in. The page navigates away and comes back through `initAuth`. */
export async function connect(url: string): Promise<void> {
  const app = await instance();
  sessionStorage.setItem(ORG_KEY, url);
  await app.loginRedirect({ scopes: scopesFor(url) });
}

/** Returns a function that always yields a valid access token for the environment. */
export function tokenProvider(session: AuthSession): () => Promise<string> {
  return async () => {
    const app = await instance();
    try {
      const r = await app.acquireTokenSilent({ scopes: scopesFor(session.url), account: session.account });
      return r.accessToken;
    } catch (e) {
      if (e instanceof InteractionRequiredAuthError) {
        await app.acquireTokenRedirect({ scopes: scopesFor(session.url), account: session.account });
        return new Promise<string>(() => {}); // the page is navigating away
      }
      throw e;
    }
  };
}

/** Forgets the account and tokens in this browser. It does not sign out of Microsoft. */
export async function disconnect(): Promise<void> {
  sessionStorage.removeItem(ORG_KEY);
  const app = await instance();
  const account = app.getActiveAccount() ?? app.getAllAccounts()[0];
  try {
    await app.clearCache(account ? { account } : undefined);
  } catch {
    /* nothing cached */
  }
  app.setActiveAccount(null);
}
