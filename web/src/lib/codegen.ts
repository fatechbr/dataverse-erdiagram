import type { ColumnMeta, EntityMeta } from "../../../shared/types";

/**
 * CRUD code samples generated from the table metadata (no AI): C# SDK (late-bound), Web API (fetch) and Xrm.WebApi.
 * Lookups get the right target type / navigation property, choices the first option value, and so on.
 */
export type CodeLang = "csharp" | "webapi" | "xrm";
export type CrudOp = "create" | "retrieve" | "retrieveMultiple" | "update" | "delete";

export interface CodegenInput {
  meta: EntityMeta;
  /** Columns to include (normally the ones shown on the card). */
  columns: ColumnMeta[];
  /** Web API collection name of a table, when known. */
  entitySetOf: (logicalName: string) => string | undefined;
  /** Environment URL, e.g. https://org.crm2.dynamics.com */
  orgUrl?: string;
}

const NO_CODE = new Set(["Virtual", "Image", "File", "EntityName", "ManagedProperty", "PartyList", "CalendarRules", "Unknown"]);
const LOOKUP = new Set(["Lookup", "Customer", "Owner"]);
const EMPTY_GUID = "00000000-0000-0000-0000-000000000000";

const readable = (cols: ColumnMeta[]) => cols.filter((c) => !NO_CODE.has(c.type));
const writable = (cols: ColumnMeta[], op: "create" | "update") =>
  readable(cols).filter(
    (c) => !c.isPrimaryId && c.type !== "Uniqueidentifier" && (op === "create" ? c.validForCreate !== false : c.validForUpdate !== false),
  );

const firstOption = (c: ColumnMeta) => c.optionSet?.options[0];
const optComment = (c: ColumnMeta) => {
  const o = firstOption(c);
  return o ? ` // ${o.label}` : "";
};
const otherTargets = (c: ColumnMeta) => (c.targets && c.targets.length > 1 ? ` // also: ${c.targets.slice(1).join(", ")}` : "");

// ---------------- C# ----------------

function csValue(c: ColumnMeta): string | null {
  switch (c.type) {
    case "String":
    case "Memo":
      return `"text"`;
    case "Integer":
      return "0";
    case "BigInt":
      return "0L";
    case "Decimal":
      return "0m";
    case "Double":
      return "0d";
    case "Money":
      return "new Money(0m)";
    case "Boolean":
      return "true";
    case "DateTime":
      return "DateTime.UtcNow";
    case "Picklist":
    case "State":
    case "Status":
      return `new OptionSetValue(${firstOption(c)?.value ?? 0})`;
    case "MultiSelectPicklist":
      return `new OptionSetValueCollection { new OptionSetValue(${firstOption(c)?.value ?? 0}) }`;
    case "Lookup":
    case "Customer":
    case "Owner":
      return `new EntityReference("${c.targets?.[0] ?? "systemuser"}", Guid.Empty)`;
    default:
      return null;
  }
}

function csType(c: ColumnMeta): string {
  switch (c.type) {
    case "String":
    case "Memo":
      return "string";
    case "Integer":
      return "int?";
    case "BigInt":
      return "long?";
    case "Decimal":
      return "decimal?";
    case "Double":
      return "double?";
    case "Money":
      return "Money";
    case "Boolean":
      return "bool?";
    case "DateTime":
      return "DateTime?";
    case "Picklist":
    case "State":
    case "Status":
      return "OptionSetValue";
    case "MultiSelectPicklist":
      return "OptionSetValueCollection";
    case "Uniqueidentifier":
      return "Guid";
    default:
      return LOOKUP.has(c.type) ? "EntityReference" : "object";
  }
}

const csAssignments = (cols: ColumnMeta[]) =>
  cols
    .map((c) => {
      const v = csValue(c);
      return v ? `    ["${c.logicalName}"] = ${v},${c.optionSet ? optComment(c) : otherTargets(c)}` : null;
    })
    .filter(Boolean)
    .join("\n");

const csColumnSet = (cols: ColumnMeta[]) => `new ColumnSet(${cols.map((c) => `"${c.logicalName}"`).join(", ")})`;

function csharp(op: CrudOp, { meta, columns }: CodegenInput): string {
  const t = meta.logicalName;
  const head = [
    "using Microsoft.Xrm.Sdk;",
    "using Microsoft.Xrm.Sdk.Query;",
    "",
    "// service: IOrganizationService (ServiceClient, plug-in context, etc.)",
  ];
  const read = readable(columns);
  switch (op) {
    case "create":
      return [...head, `var record = new Entity("${t}")`, "{", csAssignments(writable(columns, "create")), "};", "Guid id = service.Create(record);"].join("\n");
    case "retrieve":
      return [
        ...head,
        `Guid id = Guid.Parse("${EMPTY_GUID}");`,
        `Entity record = service.Retrieve("${t}", id, ${csColumnSet(read)});`,
        "",
        ...read.map((c) => `var ${safeVar(c.logicalName)} = record.GetAttributeValue<${csType(c)}>("${c.logicalName}");`),
      ].join("\n");
    case "retrieveMultiple": {
      const sample = read.find((c) => c.isPrimaryName) ?? read[0];
      const hasState = meta.columns.some((c) => c.logicalName === "statecode");
      const hasCreated = meta.columns.some((c) => c.logicalName === "createdon");
      return [
        ...head,
        `var query = new QueryExpression("${t}")`,
        "{",
        `    ColumnSet = ${csColumnSet(read)},`,
        "    PageInfo = new PagingInfo { Count = 500, PageNumber = 1 },",
        "};",
        ...(hasState ? [`query.Criteria.AddCondition("statecode", ConditionOperator.Equal, 0); // active`] : []),
        ...(hasCreated ? [`query.AddOrder("createdon", OrderType.Descending);`] : []),
        "",
        "while (true)",
        "{",
        "    EntityCollection page = service.RetrieveMultiple(query);",
        "    foreach (Entity record in page.Entities)",
        "    {",
        sample ? `        var ${safeVar(sample.logicalName)} = record.GetAttributeValue<${csType(sample)}>("${sample.logicalName}");` : "        // read the columns here",
        "    }",
        "    if (!page.MoreRecords) break;",
        "    query.PageInfo.PageNumber++;",
        "    query.PageInfo.PagingCookie = page.PagingCookie;",
        "}",
      ].join("\n");
    }
    case "update":
      return [
        ...head,
        `Guid id = Guid.Parse("${EMPTY_GUID}");`,
        `var record = new Entity("${t}", id)`,
        "{",
        csAssignments(writable(columns, "update")),
        "};",
        "service.Update(record);",
      ].join("\n");
    case "delete":
      return [...head, `Guid id = Guid.Parse("${EMPTY_GUID}");`, `service.Delete("${t}", id);`].join("\n");
  }
}

const safeVar = (n: string) => (/^(class|event|object|string|base|lock|params|operator|checked|fixed|internal|namespace|ref|out|in|is|as)$/.test(n) ? `@${n}` : n);

// ---------------- Web API / Xrm.WebApi (same JSON body) ----------------

/** Navigation property for a lookup column and one of its targets (needed by @odata.bind). */
function navProperty(meta: EntityMeta, c: ColumnMeta, target: string): string {
  const rel = meta.relationships.find((r) => r.kind === "N:1" && r.referencingAttribute === c.logicalName && r.referencedEntity === target && r.navigationProperty);
  return rel?.navigationProperty ?? (c.targets && c.targets.length > 1 ? `${c.logicalName}_${target}` : c.schemaName);
}

function jsonValue(c: ColumnMeta): string | null {
  switch (c.type) {
    case "String":
    case "Memo":
      return `"text"`;
    case "Integer":
    case "BigInt":
    case "Decimal":
    case "Double":
    case "Money":
      return "0";
    case "Boolean":
      return "true";
    case "DateTime":
      return "new Date().toISOString()";
    case "Picklist":
    case "State":
    case "Status":
      return String(firstOption(c)?.value ?? 0);
    case "MultiSelectPicklist":
      return `"${firstOption(c)?.value ?? 0}"`;
    default:
      return null;
  }
}

function jsBody(cols: ColumnMeta[], { meta, entitySetOf }: CodegenInput): string {
  const lines: string[] = [];
  for (const c of cols) {
    if (LOOKUP.has(c.type)) {
      const target = c.targets?.[0];
      if (!target) continue;
      const set = entitySetOf(target) ?? `<${target} entity set>`;
      lines.push(`  "${navProperty(meta, c, target)}@odata.bind": "/${set}(${EMPTY_GUID})",${otherTargets(c)}`);
      continue;
    }
    const v = jsonValue(c);
    if (v) lines.push(`  ${c.logicalName}: ${v},${c.optionSet ? optComment(c) : ""}`);
  }
  return ["const record = {", ...lines, "};"].join("\n");
}

/** $select for reads: lookups are returned as _column_value. */
const odataSelect = (cols: ColumnMeta[]) => readable(cols).map((c) => (LOOKUP.has(c.type) ? `_${c.logicalName}_value` : c.logicalName)).join(",");

function listOptions(meta: EntityMeta, cols: ColumnMeta[]): string {
  const parts = [`$select=${odataSelect(cols)}`];
  if (meta.columns.some((c) => c.logicalName === "statecode")) parts.push("$filter=statecode eq 0");
  if (meta.columns.some((c) => c.logicalName === "createdon")) parts.push("$orderby=createdon desc");
  return parts.join("&");
}

function webapi(op: CrudOp, input: CodegenInput): string {
  const { meta, columns, entitySetOf, orgUrl } = input;
  const set = meta.entitySetName ?? entitySetOf(meta.logicalName) ?? `<${meta.logicalName} entity set>`;
  const head = [
    `const baseUrl = "${(orgUrl ?? "https://yourorg.crm.dynamics.com").replace(/\/+$/, "")}/api/data/v9.2";`,
    "const headers = {",
    '  "OData-MaxVersion": "4.0",',
    '  "OData-Version": "4.0",',
    '  Accept: "application/json",',
    '  "Content-Type": "application/json; charset=utf-8",',
    "  Authorization: `Bearer ${token}`, // token for the environment (MSAL, etc.)",
    "};",
    "",
  ];
  const check = "if (!res.ok) throw new Error(await res.text());";
  const id = `const id = "${EMPTY_GUID}";`;
  switch (op) {
    case "create":
      return [
        ...head,
        jsBody(writable(columns, "create"), input),
        `const res = await fetch(\`\${baseUrl}/${set}\`, { method: "POST", headers, body: JSON.stringify(record) });`,
        check,
        'const newId = res.headers.get("OData-EntityId").match(/\\(([^)]+)\\)/)[1];',
      ].join("\n");
    case "retrieve":
      return [
        ...head,
        id,
        `const res = await fetch(\`\${baseUrl}/${set}(\${id})?$select=${odataSelect(columns)}\`, {`,
        '  headers: { ...headers, Prefer: \'odata.include-annotations="OData.Community.Display.V1.FormattedValue"\' },',
        "});",
        check,
        "const record = await res.json();",
      ].join("\n");
    case "retrieveMultiple":
      return [
        ...head,
        `let url = \`\${baseUrl}/${set}?${listOptions(meta, columns)}\`;`,
        "const records = [];",
        "while (url) {",
        "  const res = await fetch(url, { headers: { ...headers, Prefer: \"odata.maxpagesize=500\" } });",
        `  ${check}`,
        "  const page = await res.json();",
        "  records.push(...page.value);",
        '  url = page["@odata.nextLink"];',
        "}",
      ].join("\n");
    case "update":
      return [
        ...head,
        id,
        jsBody(writable(columns, "update"), input),
        `const res = await fetch(\`\${baseUrl}/${set}(\${id})\`, {`,
        '  method: "PATCH",',
        '  headers: { ...headers, "If-Match": "*" }, // update only, never creates (no upsert)',
        "  body: JSON.stringify(record),",
        "});",
        check,
      ].join("\n");
    case "delete":
      return [...head, id, `const res = await fetch(\`\${baseUrl}/${set}(\${id})\`, { method: "DELETE", headers });`, check].join("\n");
  }
}

function xrm(op: CrudOp, input: CodegenInput): string {
  const { meta, columns } = input;
  const t = meta.logicalName;
  const head = ["// Client script / web resource inside model-driven apps (Xrm.WebApi)", ""];
  const id = `const id = "${EMPTY_GUID}";`;
  switch (op) {
    case "create":
      return [...head, jsBody(writable(columns, "create"), input), `const result = await Xrm.WebApi.createRecord("${t}", record);`, "const newId = result.id;"].join("\n");
    case "retrieve":
      return [...head, id, `const record = await Xrm.WebApi.retrieveRecord("${t}", id, "?$select=${odataSelect(columns)}");`].join("\n");
    case "retrieveMultiple":
      return [
        ...head,
        `const result = await Xrm.WebApi.retrieveMultipleRecords("${t}", "?${listOptions(meta, columns)}", 500);`,
        "const records = result.entities;",
        "// result.nextLink is set when there are more pages",
      ].join("\n");
    case "update":
      return [...head, id, jsBody(writable(columns, "update"), input), `await Xrm.WebApi.updateRecord("${t}", id, record);`].join("\n");
    case "delete":
      return [...head, id, `await Xrm.WebApi.deleteRecord("${t}", id);`].join("\n");
  }
}

export function generateCrud(lang: CodeLang, op: CrudOp, input: CodegenInput): string {
  if (lang === "csharp") return csharp(op, input);
  if (lang === "webapi") return webapi(op, input);
  return xrm(op, input);
}

/** True when the Web API code needs metadata that older snapshots don't have (a Refresh fixes it). */
export function needsRefresh(input: CodegenInput): boolean {
  if (!input.meta.entitySetName && !input.entitySetOf(input.meta.logicalName)) return true;
  return input.columns.some((c) => LOOKUP.has(c.type) && c.targets?.length && !input.entitySetOf(c.targets[0]));
}
