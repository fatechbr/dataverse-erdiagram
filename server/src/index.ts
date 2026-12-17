import Fastify from "fastify";
import cors from "@fastify/cors";
import { mkdir, readdir, readFile, writeFile, unlink } from "node:fs/promises";
import path from "node:path";
import { loadEnvironments, saveEnvironments, ROOT, type EnvConfig } from "./config";
import { DataverseClient } from "./dataverse";
import type { DiagramFile } from "../../shared/types";

let envs: EnvConfig[] = loadEnvironments();
const clients = new Map<string, DataverseClient>();
function rebuildClients() {
  for (const e of envs) {
    const old = clients.get(e.name);
    // keep the cache if the credentials did not change
    if (!old || JSON.stringify(old.env) !== JSON.stringify(e)) clients.set(e.name, new DataverseClient(e));
  }
  for (const k of [...clients.keys()]) if (!envs.some((e) => e.name === k)) clients.delete(k);
}
rebuildClients();
const DIAGRAMS_DIR = process.env.DIAGRAMS_DIR ?? path.join(ROOT, "diagrams");
await mkdir(DIAGRAMS_DIR, { recursive: true });

const app = Fastify({ logger: { level: "info" } });
await app.register(cors, { origin: [/^http:\/\/(localhost|127\.0\.0\.1):\d+$/] });

function client(name: string): DataverseClient {
  const c = clients.get(name);
  if (!c) throw Object.assign(new Error(`Unknown environment: ${name}`), { statusCode: 404 });
  return c;
}

function safeName(name: string): string {
  const s = name.replace(/[^a-zA-Z0-9_\-. ]/g, "_").trim();
  if (!s || s.startsWith(".")) throw Object.assign(new Error("Invalid name"), { statusCode: 400 });
  return s;
}

app.setErrorHandler((err: any, _req, reply) => {
  app.log.error(err);
  reply.status(err.statusCode ?? 500).send({ error: err.message });
});

// ---- Environments (CRUD). The ClientSecret never goes back to the browser: only "hasSecret". ----
const GUID = /^[0-9a-fA-F]{8}-([0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}$/;
const bad = (msg: string) => Object.assign(new Error(msg), { statusCode: 400 });

interface EnvBody {
  name?: string;
  url?: string;
  tenantId?: string;
  clientId?: string;
  clientSecret?: string;
  isProduction?: boolean;
  isManaged?: boolean;
}

const publicEnv = (e: EnvConfig) => ({
  name: e.name,
  url: e.url,
  isProduction: e.isProduction,
  isManaged: e.isManaged,
  clientId: e.clientId,
  tenantId: e.tenantId,
  hasSecret: !!e.clientSecret,
});

/** Validates the body and builds the EnvConfig. A blank secret keeps the current one (edit). */
function buildEnv(body: EnvBody, existing?: EnvConfig): EnvConfig {
  const name = String(body.name ?? "").trim();
  if (!/^[\w\-. ]{1,40}$/.test(name)) throw bad("Invalid name: use up to 40 letters, digits, spaces, hyphens or dots.");
  let url: string;
  try {
    const u = new URL(String(body.url ?? "").trim());
    if (u.protocol !== "https:") throw new Error();
    url = u.origin;
  } catch {
    throw bad("Invalid URL: use https://yourorg.crm.dynamics.com");
  }
  const tenantId = String(body.tenantId ?? "").trim();
  const clientId = String(body.clientId ?? "").trim();
  if (!GUID.test(tenantId)) throw bad("Tenant ID must be a GUID.");
  if (!GUID.test(clientId)) throw bad("Client ID must be a GUID.");
  const clientSecret = String(body.clientSecret ?? "").trim() || existing?.clientSecret || "";
  if (!clientSecret) throw bad("Client Secret is required.");
  return { name, url, tenantId, clientId, clientSecret, isProduction: !!body.isProduction, isManaged: !!body.isManaged };
}

app.get("/api/environments", async () => envs.map(publicEnv));

app.post<{ Body: EnvBody }>("/api/environments", async (req) => {
  const e = buildEnv(req.body ?? {});
  if (envs.some((x) => x.name.toLowerCase() === e.name.toLowerCase())) throw bad(`An environment named "${e.name}" already exists.`);
  envs = [...envs, e];
  saveEnvironments(envs);
  rebuildClients();
  return publicEnv(e);
});

app.put<{ Params: { name: string }; Body: EnvBody }>("/api/environments/:name", async (req) => {
  const idx = envs.findIndex((x) => x.name === req.params.name);
  if (idx < 0) throw Object.assign(new Error("Environment not found"), { statusCode: 404 });
  const e = buildEnv(req.body ?? {}, envs[idx]);
  if (envs.some((x, i) => i !== idx && x.name.toLowerCase() === e.name.toLowerCase())) throw bad(`An environment named "${e.name}" already exists.`);
  envs = envs.map((x, i) => (i === idx ? e : x));
  saveEnvironments(envs);
  rebuildClients();
  return publicEnv(e);
});

app.delete<{ Params: { name: string } }>("/api/environments/:name", async (req) => {
  if (!envs.some((x) => x.name === req.params.name)) throw Object.assign(new Error("Environment not found"), { statusCode: 404 });
  envs = envs.filter((x) => x.name !== req.params.name);
  saveEnvironments(envs);
  rebuildClients();
  return { ok: true };
});

/** Tests credentials without saving. `existingName` reuses the secret that is already saved. */
app.post<{ Body: EnvBody & { existingName?: string } }>("/api/environments/test", async (req) => {
  const existing = envs.find((x) => x.name === req.body?.existingName);
  const e = buildEnv({ ...req.body, name: req.body?.name || "test" }, existing);
  try {
    const r = await new DataverseClient(e).test();
    return { ok: true, organizationId: r.organizationId };
  } catch (err: any) {
    return { ok: false, error: String(err.message ?? err).slice(0, 400) };
  }
});

app.get<{ Params: { env: string } }>("/api/:env/entities", async (req) => client(req.params.env).listEntities());

app.get<{ Params: { env: string } }>("/api/:env/solutions", async (req) => client(req.params.env).listSolutions());

app.get<{ Params: { env: string; id: string } }>("/api/:env/solutions/:id/entities", async (req) =>
  client(req.params.env).solutionEntities(req.params.id),
);

app.get<{ Params: { env: string; name: string }; Querystring: { refresh?: string } }>(
  "/api/:env/entity/:name",
  async (req) => client(req.params.env).getEntity(req.params.name, req.query.refresh === "1"),
);

// Many at once (for large solutions)
app.post<{ Params: { env: string }; Body: { names: string[]; refresh?: boolean } }>(
  "/api/:env/entities/batch",
  async (req) => {
    const c = client(req.params.env);
    const names = [...new Set(req.body.names)].slice(0, 300);
    const results = await Promise.allSettled(names.map((n) => c.getEntity(n, !!req.body.refresh)));
    const ok = results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
    const errors = results.flatMap((r, i) => (r.status === "rejected" ? [{ name: names[i], error: String(r.reason?.message ?? r.reason) }] : []));
    return { entities: ok, errors };
  },
);

// ---- Diagrams saved on disk (/diagrams folder) ----
app.get("/api/diagrams", async () => {
  const files = (await readdir(DIAGRAMS_DIR)).filter((f) => f.endsWith(".json"));
  const out = [];
  for (const f of files) {
    try {
      const d = JSON.parse(await readFile(path.join(DIAGRAMS_DIR, f), "utf8")) as DiagramFile;
      out.push({ file: f.replace(/\.json$/, ""), name: d.name, environment: d.environment, solution: d.solution, tables: d.tables.length, updatedAt: d.updatedAt });
    } catch {
      /* ignore invalid files */
    }
  }
  return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
});

app.get<{ Params: { file: string } }>("/api/diagrams/:file", async (req) =>
  JSON.parse(await readFile(path.join(DIAGRAMS_DIR, safeName(req.params.file) + ".json"), "utf8")),
);

app.put<{ Params: { file: string }; Body: DiagramFile }>("/api/diagrams/:file", { bodyLimit: 50 * 1024 * 1024 }, async (req) => {
  if (req.body?.format !== "dataverse-erdiagram") throw Object.assign(new Error("Invalid diagram file"), { statusCode: 400 });
  await writeFile(path.join(DIAGRAMS_DIR, safeName(req.params.file) + ".json"), JSON.stringify(req.body, null, 2), "utf8");
  return { ok: true };
});

app.delete<{ Params: { file: string } }>("/api/diagrams/:file", async (req) => {
  await unlink(path.join(DIAGRAMS_DIR, safeName(req.params.file) + ".json"));
  return { ok: true };
});

const port = Number(process.env.PORT ?? 3001);
await app.listen({ port, host: "127.0.0.1" });
