import { readFileSync, existsSync, writeFileSync, renameSync, copyFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(__dirname, "../..");

export interface EnvConfig {
  name: string;
  url: string;
  isProduction: boolean;
  isManaged: boolean;
  clientId: string;
  clientSecret: string;
  tenantId: string;
}

const configFile = () => process.env.CONFIG_PATH ?? path.join(ROOT, "config.json");

/** Normalizes keys: strips spaces and ":" and ignores case ("name:" -> "name", "isProduction " -> "isproduction"). */
function norm(obj: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) out[k.replace(/[\s:]+/g, "").toLowerCase()] = v;
  return out;
}

/** Without a config.json the list starts empty: environments are created from the UI. */
export function loadEnvironments(): EnvConfig[] {
  const file = configFile();
  if (!existsSync(file)) return [];
  const raw = JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  const list: Record<string, unknown>[] = raw.Environments ?? raw.environments ?? [];
  return list.map((e) => {
    const n = norm(e);
    return {
      name: String(n.name),
      url: String(n.url).replace(/\/+$/, ""),
      isProduction: Boolean(n.isproduction),
      isManaged: Boolean(n.ismanaged),
      clientId: String(n.clientid),
      clientSecret: String(n.clientsecret),
      tenantId: String(n.tenantid),
    };
  });
}

/** Writes config.json (normalized format). On the first write it keeps a copy of the original in config.json.bak. */
export function saveEnvironments(list: EnvConfig[]): void {
  const file = configFile();
  if (existsSync(file) && !existsSync(file + ".bak")) copyFileSync(file, file + ".bak");
  const data = {
    Environments: list.map((e) => ({
      name: e.name,
      isProduction: e.isProduction,
      isManaged: e.isManaged,
      url: e.url,
      ClientId: e.clientId,
      ClientSecret: e.clientSecret,
      TenantId: e.tenantId,
    })),
  };
  const tmp = file + ".tmp";
  writeFileSync(tmp, JSON.stringify(data, null, 2), { encoding: "utf8", mode: 0o600 });
  renameSync(tmp, file);
}
