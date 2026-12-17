import { browserSession } from "./lib/session";
import type { DiagramFile, EntityMeta, EntitySummary, EnvironmentInfo, EnvironmentInput, SolutionSummary } from "../../shared/types";

async function req<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: init?.body ? { "Content-Type": "application/json" } : undefined,
  });
  if (!res.ok) {
    let msg = res.statusText;
    try {
      msg = (await res.json()).error ?? msg;
    } catch {
      /* noop */
    }
    throw new Error(msg);
  }
  return res.json();
}

export interface SavedDiagramInfo {
  file: string;
  name: string;
  environment: string;
  solution?: string;
  tables: number;
  updatedAt: string;
}

const batchLimit = 300;

/** When signed in through Microsoft (browser mode) metadata is read directly from Dataverse. */
const direct = () => browserSession()?.client;

async function batchDirect(c: NonNullable<ReturnType<typeof direct>>, names: string[], refresh: boolean) {
  const list = [...new Set(names)].slice(0, batchLimit);
  const results = await Promise.allSettled(list.map((n) => c.getEntity(n, refresh)));
  return {
    entities: results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : [])),
    errors: results.flatMap((r, i) => (r.status === "rejected" ? [{ name: list[i], error: String(r.reason?.message ?? r.reason) }] : [])),
  };
}

export const api = {
  environments: async (): Promise<EnvironmentInfo[]> => {
    const b = browserSession();
    if (b) return [{ name: b.name, url: b.url, isProduction: false, isManaged: false }];
    return req<EnvironmentInfo[]>("/api/environments");
  },
  createEnvironment: (b: EnvironmentInput) => req<EnvironmentInfo>("/api/environments", { method: "POST", body: JSON.stringify(b) }),
  updateEnvironment: (oldName: string, b: EnvironmentInput) =>
    req<EnvironmentInfo>(`/api/environments/${encodeURIComponent(oldName)}`, { method: "PUT", body: JSON.stringify(b) }),
  deleteEnvironment: (name: string) => req<{ ok: boolean }>(`/api/environments/${encodeURIComponent(name)}`, { method: "DELETE" }),
  testEnvironment: (b: EnvironmentInput & { existingName?: string }) =>
    req<{ ok: boolean; organizationId?: string; error?: string }>("/api/environments/test", { method: "POST", body: JSON.stringify(b) }),
  entities: (env: string) => (direct() ? direct()!.listEntities() : req<EntitySummary[]>(`/api/${env}/entities`)),
  solutions: (env: string) => (direct() ? direct()!.listSolutions() : req<SolutionSummary[]>(`/api/${env}/solutions`)),
  solutionEntities: (env: string, id: string) =>
    direct() ? direct()!.solutionEntities(id) : req<string[]>(`/api/${env}/solutions/${id}/entities`),
  entity: (env: string, name: string, refresh = false) =>
    direct() ? direct()!.getEntity(name, refresh) : req<EntityMeta>(`/api/${env}/entity/${encodeURIComponent(name)}${refresh ? "?refresh=1" : ""}`),
  batch: (env: string, names: string[], refresh = false) =>
    direct()
      ? batchDirect(direct()!, names, refresh)
      : req<{ entities: EntityMeta[]; errors: { name: string; error: string }[] }>(`/api/${env}/entities/batch`, {
          method: "POST",
          body: JSON.stringify({ names, refresh }),
        }),
  listDiagrams: () => req<SavedDiagramInfo[]>("/api/diagrams"),
  getDiagram: (file: string) => req<DiagramFile>(`/api/diagrams/${encodeURIComponent(file)}`),
  saveDiagram: (file: string, d: DiagramFile) =>
    req<{ ok: boolean }>(`/api/diagrams/${encodeURIComponent(file)}`, { method: "PUT", body: JSON.stringify(d) }),
  deleteDiagram: (file: string) => req<{ ok: boolean }>(`/api/diagrams/${encodeURIComponent(file)}`, { method: "DELETE" }),
};
