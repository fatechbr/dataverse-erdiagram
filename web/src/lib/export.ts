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
      if (isPolymorphic(c)) notes.push(`polimórfico → ${c.targets!.join(" | ")}`);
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
    d.push(isPolymorphic(c) ? `**Lookup polimórfico** → ${c.targets.map((x) => `\`${x}\``).join(", ")}` : `Lookup → \`${c.targets[0]}\``);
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
  const filterLabel = { all: "todas as colunas", custom: "somente colunas customizadas", system: "somente colunas de sistema" }[settings.columnFilter];
  const set = new Set(tables);
  const L: string[] = [];
  L.push(`# ${name}`, "");
  L.push(`- Ambiente: \`${environment}\``);
  if (solution) L.push(`- Solution: \`${solution}\``);
  L.push(`- Gerado em: ${new Date().toISOString()}`);
  L.push(`- Filtro de colunas: ${filterLabel}${settings.hideAudit ? " (sem colunas de auditoria)" : ""}`);
  L.push(`- Tabelas: ${tables.length}`, "");
  L.push("## Diagrama de relacionamento", "", "```mermaid", toMermaid(tables, meta, settings, compact), "```", "");
  L.push("## Índice", "");
  for (const t of tables) if (meta[t]) L.push(`- [${meta[t].displayName}](#${t}) — \`${t}\``);
  L.push("");
  for (const t of tables) {
    const m = meta[t];
    if (!m) continue;
    if (compact.has(t)) {
      L.push(`## ${t}`, "", `**${m.displayName}** � ${m.isCustom ? "tabela customizada" : "tabela de sistema"} � _abstra�da (colunas omitidas)_`, "");
      continue;
    }
    const cols = visibleColumns(m, settings);
    L.push(`## ${t}`, "");
    L.push(`**${m.displayName}** · ${m.isCustom ? "tabela customizada" : "tabela de sistema"} · PK \`${m.primaryIdAttribute}\`${m.primaryNameAttribute ? ` · nome \`${m.primaryNameAttribute}\`` : ""}`, "");
    L.push("### Colunas", "", "| Coluna | Nome de exibição | Tipo | Origem | Obrig. | Detalhes |", "|---|---|---|---|---|---|");
    for (const c of cols) {
      const req = c.required === "SystemRequired" || c.required === "ApplicationRequired" ? "sim" : c.required === "Recommended" ? "recomendado" : "";
      L.push(`| \`${c.logicalName}\`${c.isPrimaryId ? " 🔑" : ""} | ${clean(c.displayName)} | ${c.type} | ${c.isCustom ? "custom" : "sistema"} | ${req} | ${colDetails(c)} |`);
    }
    L.push("");
    const out = cols.filter((c) => c.targets?.length);
    const incoming = m.relationships.filter((r) => r.kind === "1:N" && r.referencedEntity === t);
    const nn = m.relationships.filter((r) => r.kind === "N:N");
    L.push("### Relacionamentos", "");
    if (!out.length && !incoming.length && !nn.length) L.push("_Nenhum._", "");
    for (const c of out) {
      for (const target of c.targets!) {
        L.push(`- **N:1** \`${c.logicalName}\` → \`${target}\`${isPolymorphic(c) ? " _(polimórfico)_" : ""}${set.has(target) ? "" : " _(fora do diagrama)_"}`);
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
