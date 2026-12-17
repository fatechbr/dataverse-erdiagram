import { DataverseClient as CoreClient } from "../../shared/dataverse";
import type { EnvConfig } from "./config";

/** App-only token (client credentials) for the local server mode. */
function tokenProvider(env: EnvConfig): () => Promise<string> {
  let token: { value: string; exp: number } | undefined;
  return async () => {
    if (token && token.exp > Date.now() + 60_000) return token.value;
    const res = await fetch(`https://login.microsoftonline.com/${env.tenantId}/oauth2/v2.0/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "client_credentials",
        client_id: env.clientId,
        client_secret: env.clientSecret,
        scope: `${env.url}/.default`,
      }),
    });
    const json: any = await res.json();
    if (!res.ok) throw new Error(`Authentication failed (${env.name}): ${json.error_description ?? res.statusText}`);
    token = { value: json.access_token, exp: Date.now() + json.expires_in * 1000 };
    return token.value;
  };
}

export class DataverseClient extends CoreClient {
  constructor(public env: EnvConfig) {
    super(env.url, tokenProvider(env));
  }
}
