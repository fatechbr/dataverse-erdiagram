/** Where the app runs: a regular web page or a Chrome/Edge extension page. */
export const isExtension = (): boolean =>
  /-extension:$/.test(location.protocol) && !!(globalThis as any).chrome?.runtime?.id;

/** "Dataverse ER Diagram" app registration (multi-tenant, SPA redirect). Used by the website. */
export const WEB_CLIENT_ID: string = import.meta.env.VITE_CLIENT_ID ?? "4c8a7ae3-e28c-443a-82e4-1bac889e7fcc";

/**
 * Well-known public client used by community Dataverse tools (e.g. Dataverse REST Builder),
 * with the redirect URI https://callbackurl. Used by the browser extension.
 */
export const EXT_CLIENT_ID = "51f81489-12ee-4a9e-aaae-a2591f45987d";

export const defaultClientId = () => (isExtension() ? EXT_CLIENT_ID : WEB_CLIENT_ID);

const KEY = "dverd.clientId";
const GUID = /^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

/** The client ID chosen in "Advanced" on the landing page, or the default for this target. */
export function getClientId(): string {
  const v = localStorage.getItem(KEY);
  return v && GUID.test(v) ? v : defaultClientId();
}

/** Saves a custom client ID. Blank restores the default. */
export function setClientId(value: string): void {
  const v = value.trim();
  if (!v) {
    localStorage.removeItem(KEY);
    return;
  }
  if (!GUID.test(v)) throw new Error("The client ID must be a GUID, e.g. 00000000-0000-0000-0000-000000000000.");
  localStorage.setItem(KEY, v.toLowerCase());
}

export const customClientId = (): string => {
  const v = localStorage.getItem(KEY);
  return v && GUID.test(v) ? v : "";
};
