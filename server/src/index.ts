import Fastify from "fastify";
import cors from "@fastify/cors";
import { mkdir, readdir, readFile, writeFile, unlink } from "node:fs/promises";
import path from "node:path";
import { loadEnvironments, ROOT } from "./config";
import { DataverseClient } from "./dataverse";
import type { DiagramFile } from "../../shared/types";

const envs = loadEnvironments();
const clients = new Map(envs.map((e) => [e.name, new DataverseClient(e)]));
const DIAGRAMS_DIR = process.env.DIAGRAMS_DIR ?? path.join(ROOT, "diagrams");
await mkdir(DIAGRAMS_DIR, { recursive: true });

const app = Fastify({ logger: { level: "info" } });
await app.register(cors, { origin: [/^http:\/\/(localhost|127\.0\.0\.1):\d+$/] });

function client(name: string): DataverseClient {
  const c = clients.get(name);
  if (!c) throw Object.assign(new Error(`Ambiente desconhecido: ${name}`), { statusCode: 404 });
  return c;
}

function safeName(name: string): string {
  const s = name.replace(/[^a-zA-Z0-9_\-. ]/g, "_").trim();
  if (!s || s.startsWith(".")) throw Object.assign(new Error("Nome inválido"), { statusCode: 400 });
  return s;
}

app.setErrorHandler((err: any, _req, reply) => {
  app.log.error(err);
  reply.status(err.statusCode ?? 500).send({ error: err.message });
});

// Nunca devolve ClientId/Secret/Tenant ao browser.
app.get("/api/environments", async () =>
  envs.map((e) => ({ name: e.name, url: e.url, isProduction: e.isProduction, isManaged: e.isManaged })),
);

app.get<{ Params: { env: string } }>("/api/:env/entities", async (req) => client(req.params.env).listEntities());

app.get<{ Params: { env: string } }>("/api/:env/solutions", async (req) => client(req.params.env).listSolutions());

app.get<{ Params: { env: string; id: string } }>("/api/:env/solutions/:id/entities", async (req) =>
  client(req.params.env).solutionEntities(req.params.id),
);

app.get<{ Params: { env: string; name: string }; Querystring: { refresh?: string } }>(
  "/api/:env/entity/:name",
  async (req) => client(req.params.env).getEntity(req.params.name, req.query.refresh === "1"),
);

// Vários de uma vez (para solutions grandes)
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

// ---- Diagramas salvos no disco (pasta /diagrams) ----
app.get("/api/diagrams", async () => {
  const files = (await readdir(DIAGRAMS_DIR)).filter((f) => f.endsWith(".json"));
  const out = [];
  for (const f of files) {
    try {
      const d = JSON.parse(await readFile(path.join(DIAGRAMS_DIR, f), "utf8")) as DiagramFile;
      out.push({ file: f.replace(/\.json$/, ""), name: d.name, environment: d.environment, solution: d.solution, tables: d.tables.length, updatedAt: d.updatedAt });
    } catch {
      /* ignora arquivos inválidos */
    }
  }
  return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
});

app.get<{ Params: { file: string } }>("/api/diagrams/:file", async (req) =>
  JSON.parse(await readFile(path.join(DIAGRAMS_DIR, safeName(req.params.file) + ".json"), "utf8")),
);

app.put<{ Params: { file: string }; Body: DiagramFile }>("/api/diagrams/:file", { bodyLimit: 50 * 1024 * 1024 }, async (req) => {
  if (req.body?.format !== "dataverse-erdiagram") throw Object.assign(new Error("Arquivo de diagrama inválido"), { statusCode: 400 });
  await writeFile(path.join(DIAGRAMS_DIR, safeName(req.params.file) + ".json"), JSON.stringify(req.body, null, 2), "utf8");
  return { ok: true };
});

app.delete<{ Params: { file: string } }>("/api/diagrams/:file", async (req) => {
  await unlink(path.join(DIAGRAMS_DIR, safeName(req.params.file) + ".json"));
  return { ok: true };
});

const port = Number(process.env.PORT ?? 3001);
await app.listen({ port, host: "127.0.0.1" });
