import { DataverseClient } from "../../../shared/dataverse";

export type Mode = "browser" | "server";

export interface BrowserSession {
  url: string;
  /** Short name used as the environment name, e.g. "contoso". */
  name: string;
  userName: string;
  client: DataverseClient;
}

let current: BrowserSession | null = null;

/** Metadata is read straight from Dataverse with the signed-in user's token (website or extension). */
export function startBrowserSession(s: { url: string; userName: string; getToken: () => Promise<string> }): BrowserSession {
  current = {
    url: s.url,
    name: new URL(s.url).hostname.split(".")[0],
    userName: s.userName,
    client: new DataverseClient(s.url, s.getToken),
  };
  return current;
}

export const browserSession = () => current;

export function endBrowserSession() {
  current = null;
}
