import { readFileSync, existsSync } from "node:fs";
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

/** Normaliza chaves: tira espaços/":" e ignora maiúsculas ("name:" -> "name", "isProduction " -> "isproduction"). */
function norm(obj: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) out[k.replace(/[\s:]+/g, "").toLowerCase()] = v;
  return out;
}

export function loadEnvironments(): EnvConfig[] {
  const file = process.env.CONFIG_PATH ?? path.join(ROOT, "config.json");
  if (!existsSync(file)) {
    throw new Error(`config.json não encontrado em ${file}. Copie config.example.json para config.json.`);
  }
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
