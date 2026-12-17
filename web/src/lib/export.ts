import type { ColumnMeta, DiagramSettings, EntityMeta } from "../../../shared/types";
import { isPolymorphic, optionSetLabel, visibleColumns, buildEdges } from "./diagram";

const clean = (s: string) => s.replace(/["\r\n|]/g, " ").trim();
const mermaidType = (t: string) => t.toLowerCase().replace(/[^a-z0-9]/g, "") || "unknown";

export function toMermaid(tables: string[], meta: Record<string, EntityMeta>, s: DiagramSettings, compact: Set<string> = new Set()): string {
  const L: string[] = ["erDiagram"];
  for (const t of tables) {
    const m = meta[t];
    if (!m) continue;
    if (compact.has(t)) {
      L.push(`  ${t} {`, `    string ${m.primaryIdAttribute} PK`, "  }");
      continue;
    }
    L.push(`  ${t} {`);
    for (const c of visibleColumns(m, s)) {
      const keys = [c.isPrimaryId ? "PK" : c.targets?.length ? "FK" : ""].filter(Boolean).join(",");
      const notes: string[] = [];
      if (c.displayName && c.displayName !== c.logicalName) notes.push(c.displayName);
      if (isPolymorphic(c)) notes.push(`polymorphic → ${c.targets!.join(" | ")}`);
      if (c.optionSet) notes.push(`choice ${optionSetLabel(c)}`);
      L.push(`    ${mermaidType(c.type)} ${c.logicalName}${keys ? " " + keys : ""}${notes.length ? ` "${clean(notes.join("; "))}"` : ""}`);
    }
    L.push("  }");
  }
  for (const e of buildEdges(tables, meta, s)) {
    if (e.kind === "N:N") L.push(`  ${e.source} }o--o{ ${e.target} : "${clean(e.label.replace("N:N · ", ""))}"`);
    else L.push(`  ${e.source} }o--${e.required ? "||" : "o|"} ${e.target} : "${clean(e.label)}"`);
  }
  return L.join("\n");
}

function colDetails(c: ColumnMeta): string {
  const d: string[] = [];
  if (c.targets?.length) {
    d.push(isPolymorphic(c) ? `**Polymorphic lookup** → ${c.targets.map((x) => `\`${x}\``).join(", ")}` : `Lookup → \`${c.targets[0]}\``);
  }
  if (c.optionSet) {
    const kind = c.optionSet.isGlobal ? `Choice **global** \`${c.optionSet.name}\`` : "Choice **local**";
    d.push(`${kind}: ${c.optionSet.options.map((o) => `${o.value}=${clean(o.label)}`).join("; ")}`);
  }
  return d.join("<br>");
}

export function toMarkdown(args: {
  name: string;
  environment: string;
  solution?: string;
  tables: string[];
  meta: Record<string, EntityMeta>;
  settings: DiagramSettings;
  compact?: Set<string>;
}): string {
  const { name, environment, solution, tables, meta, settings } = args;
  const compact = args.compact ?? new Set<string>();
  const filterLabel = { all: "all columns", custom: "custom columns only", system: "system columns only" }[settings.columnFilter];
  const set = new Set(tables);
  const L: string[] = [];
  L.push(`# ${name}`, "");
  L.push(`- Environment: \`${environment}\``);
  if (solution) L.push(`- Solution: \`${solution}\``);
  L.push(`- Generated at: ${new Date().toISOString()}`);
  L.push(`- Column filter: ${filterLabel}${settings.hideAudit ? " (audit columns hidden)" : ""}`);
  L.push(`- Tables: ${tables.length}`, "");
  L.push("## Entity relationship diagram", "", "```mermaid", toMermaid(tables, meta, settings, compact), "```", "");
  L.push("## Index", "");
  for (const t of tables) if (meta[t]) L.push(`- [${meta[t].displayName}](#${t}) — \`${t}\``);
  L.push("");
  for (const t of tables) {
    const m = meta[t];
    if (!m) continue;
    if (compact.has(t)) {
      L.push(`## ${t}`, "", `**${m.displayName}** · ${m.isCustom ? "custom table" : "system table"} · _abstracted (columns omitted)_`, "");
      continue;
    }
    const cols = visibleColumns(m, settings);
    L.push(`## ${t}`, "");
    L.push(`**${m.displayName}** · ${m.isCustom ? "custom table" : "system table"} · PK \`${m.primaryIdAttribute}\`${m.primaryNameAttribute ? ` · name \`${m.primaryNameAttribute}\`` : ""}`, "");
    L.push("### Columns", "", "| Column | Display name | Type | Origin | Required | Details |", "|---|---|---|---|---|---|");
    for (const c of cols) {
      const req = c.required === "SystemRequired" || c.required === "ApplicationRequired" ? "yes" : c.required === "Recommended" ? "recommended" : "";
      L.push(`| \`${c.logicalName}\`${c.isPrimaryId ? " 🔑" : ""} | ${clean(c.displayName)} | ${c.type} | ${c.isCustom ? "custom" : "system"} | ${req} | ${colDetails(c)} |`);
    }
    L.push("");
    const out = cols.filter((c) => c.targets?.length);
    const incoming = m.relationships.filter((r) => r.kind === "1:N" && r.referencedEntity === t);
    const nn = m.relationships.filter((r) => r.kind === "N:N");
    L.push("### Relationships", "");
    if (!out.length && !incoming.length && !nn.length) L.push("_None._", "");
    for (const c of out) {
      for (const target of c.targets!) {
        L.push(`- **N:1** \`${c.logicalName}\` → \`${target}\`${isPolymorphic(c) ? " _(polymorphic)_" : ""}${set.has(target) ? "" : " _(not in the diagram)_"}`);
      }
    }
    for (const r of incoming) {
      if (!settings.hideAudit || !/^(createdby|modifiedby|createdonbehalfby|modifiedonbehalfby|ownerid|owninguser|owningteam)$/.test(r.referencingAttribute ?? ""))
        if (set.has(r.referencingEntity!)) L.push(`- **1:N** \`${r.referencingEntity}\` via \`${r.referencingAttribute}\``);
    }
    for (const r of nn) L.push(`- **N:N** \`${r.entity1}\` ↔ \`${r.entity2}\` (\`${r.schemaName}\`)`);
    L.push("");
  }
  return L.join("\n");
}

export function download(filename: string, content: string | Blob, type = "text/plain") {
  const blob = content instanceof Blob ? content : new Blob([content], { type: `${type};charset=utf-8` });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
