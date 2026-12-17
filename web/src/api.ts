import type { DiagramFile, EntityMeta, EntitySummary, EnvironmentInfo, SolutionSummary } from "../../shared/types";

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

export const api = {
  environments: () => req<EnvironmentInfo[]>("/api/environments"),
  entities: (env: string) => req<EntitySummary[]>(`/api/${env}/entities`),
  solutions: (env: string) => req<SolutionSummary[]>(`/api/${env}/solutions`),
  solutionEntities: (env: string, id: string) => req<string[]>(`/api/${env}/solutions/${id}/entities`),
  entity: (env: string, name: string, refresh = false) =>
    req<EntityMeta>(`/api/${env}/entity/${encodeURIComponent(name)}${refresh ? "?refresh=1" : ""}`),
  batch: (env: string, names: string[], refresh = false) =>
    req<{ entities: EntityMeta[]; errors: { name: string; error: string }[] }>(`/api/${env}/entities/batch`, {
      method: "POST",
      body: JSON.stringify({ names, refresh }),
    }),
  listDiagrams: () => req<SavedDiagramInfo[]>("/api/diagrams"),
  getDiagram: (file: string) => req<DiagramFile>(`/api/diagrams/${encodeURIComponent(file)}`),
  saveDiagram: (file: string, d: DiagramFile) =>
    req<{ ok: boolean }>(`/api/diagrams/${encodeURIComponent(file)}`, { method: "PUT", body: JSON.stringify(d) }),
  deleteDiagram: (file: string) => req<{ ok: boolean }>(`/api/diagrams/${encodeURIComponent(file)}`, { method: "DELETE" }),
};
