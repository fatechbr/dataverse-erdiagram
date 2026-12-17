import type { ColumnMeta, DiagramSettings, EntityMeta } from "../../../shared/types";

export const DEFAULT_SETTINGS: DiagramSettings = {
  columnFilter: "custom",
  hideAudit: true,
  showOptions: false,
  onlyKeyColumns: false,
};

const AUDIT = new Set([
  "createdon",
  "createdby",
  "createdonbehalfby",
  "modifiedon",
  "modifiedby",
  "modifiedonbehalfby",
  "ownerid",
  "owninguser",
  "owningteam",
  "owningbusinessunit",
  "versionnumber",
  "importsequencenumber",
  "overriddencreatedon",
  "timezoneruleversionnumber",
  "utcconversiontimezonecode",
]);

/** "Base" tables that would blow up the diagram when expanding lookups in depth. */
export const BASE_TABLES = new Set([
  "systemuser",
  "team",
  "businessunit",
  "organization",
  "transactioncurrency",
  "calendar",
  "queue",
  "role",
  "owner",
  "equipment",
  "territory",
  "subject",
  "uom",
  "uomschedule",
  "knowledgearticle",
  "email",
  "activitypointer",
]);

export const LOOKUP_TYPES = new Set(["Lookup", "Owner", "Customer"]);
export const CHOICE_TYPES = new Set(["Picklist", "MultiSelectPicklist", "State", "Status", "Boolean"]);

export function isPolymorphic(c: ColumnMeta): boolean {
  return !!c.targets && (c.targets.length > 1 || c.type === "Customer" || c.type === "Owner");
}

export function visibleColumns(meta: EntityMeta, s: DiagramSettings): ColumnMeta[] {
  return meta.columns.filter((c) => {
    const key = c.isPrimaryId || c.isPrimaryName;
    if (s.hideAudit && AUDIT.has(c.logicalName)) return false;
    if (s.columnFilter === "custom" && !c.isCustom && !key) return false;
    if (s.columnFilter === "system" && c.isCustom) return false;
    if (s.onlyKeyColumns && !key && !LOOKUP_TYPES.has(c.type) && !CHOICE_TYPES.has(c.type)) return false;
    return true;
  });
}

export interface DiagramEdge {
  id: string;
  source: string;
  target: string;
  column?: string;
  kind: "N:1" | "N:N";
  polymorphic: boolean;
  required: boolean;
  label: string;
}

export function buildEdges(tables: string[], meta: Record<string, EntityMeta>, s: DiagramSettings): DiagramEdge[] {
  const inDiagram = new Set(tables);
  const edges: DiagramEdge[] = [];
  const nn = new Set<string>();
  for (const t of tables) {
    const m = meta[t];
    if (!m) continue;
    for (const c of visibleColumns(m, s)) {
      if (!c.targets?.length) continue;
      const poly = isPolymorphic(c);
      for (const target of c.targets) {
        if (!inDiagram.has(target)) continue;
        edges.push({
          id: `${t}.${c.logicalName}->${target}`,
          source: t,
          target,
          column: c.logicalName,
          kind: "N:1",
          polymorphic: poly,
          required: c.required === "SystemRequired" || c.required === "ApplicationRequired",
          label: poly ? `${c.logicalName} · polymorphic` : c.logicalName,
        });
      }
    }
    for (const r of m.relationships) {
      if (r.kind !== "N:N" || !r.entity1 || !r.entity2) continue;
      if (!inDiagram.has(r.entity1) || !inDiagram.has(r.entity2) || nn.has(r.schemaName)) continue;
      nn.add(r.schemaName);
      edges.push({
        id: `nn:${r.schemaName}`,
        source: r.entity1,
        target: r.entity2,
        kind: "N:N",
        polymorphic: false,
        required: false,
        label: `N:N · ${r.schemaName}`,
      });
    }
  }
  return edges;
}

export function optionSetLabel(c: ColumnMeta): string {
  if (!c.optionSet) return "";
  return c.optionSet.isGlobal ? `global · ${c.optionSet.name}` : "local";
}

// ---------- Diff between the saved snapshot and the current metadata ----------

export interface EntityDiff {
  table: string;
  added: string[];
  removed: string[];
  changed: string[];
}

export function diffEntity(oldM: EntityMeta | undefined, newM: EntityMeta): EntityDiff | null {
  if (!oldM) return null;
  const o = new Map(oldM.columns.map((c) => [c.logicalName, c]));
  const n = new Map(newM.columns.map((c) => [c.logicalName, c]));
  const added = [...n.keys()].filter((k) => !o.has(k));
  const removed = [...o.keys()].filter((k) => !n.has(k));
  const changed: string[] = [];
  for (const [k, nc] of n) {
    const oc = o.get(k);
    if (!oc) continue;
    const parts: string[] = [];
    if (oc.type !== nc.type) parts.push(`tipo ${oc.type} → ${nc.type}`);
    if ((oc.targets ?? []).join() !== (nc.targets ?? []).join()) parts.push(`alvos [${(oc.targets ?? []).join(", ")}] → [${(nc.targets ?? []).join(", ")}]`);
    const oo = (oc.optionSet?.options ?? []).map((x) => `${x.value}=${x.label}`).join("|");
    const no = (nc.optionSet?.options ?? []).map((x) => `${x.value}=${x.label}`).join("|");
    if (oo !== no) parts.push("choice options changed");
    if (oc.displayName !== nc.displayName) parts.push(`name "${oc.displayName}" → "${nc.displayName}"`);
    if (parts.length) changed.push(`${k}: ${parts.join("; ")}`);
  }
  if (!added.length && !removed.length && !changed.length) return null;
  return { table: newM.logicalName, added, removed, changed };
}
