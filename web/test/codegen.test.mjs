import test from "node:test";
import assert from "node:assert/strict";
import { generateCrud, needsRefresh } from "../src/lib/codegen.ts";

const col = (logicalName, type, extra = {}) => ({
  logicalName,
  schemaName: logicalName,
  displayName: logicalName,
  type,
  isCustom: false,
  isPrimaryId: false,
  isPrimaryName: false,
  required: "None",
  ...extra,
});

const contact = {
  logicalName: "contact",
  schemaName: "Contact",
  displayName: "Contact",
  isCustom: false,
  primaryIdAttribute: "contactid",
  primaryNameAttribute: "fullname",
  entitySetName: "contacts",
  fetchedAt: "",
  columns: [
    col("contactid", "Uniqueidentifier", { isPrimaryId: true }),
    col("fullname", "String", { isPrimaryName: true, validForCreate: false, validForUpdate: false }),
    col("firstname", "String"),
    col("statecode", "State", { validForCreate: false, optionSet: { name: "x", isGlobal: false, options: [{ value: 0, label: "Active" }] } }),
    col("parentcustomerid", "Customer", { targets: ["account", "contact"] }),
    col("kcs_aluno", "Lookup", { schemaName: "kcs_Aluno", targets: ["contact"] }),
    col("createdon", "DateTime", { validForCreate: false, validForUpdate: false }),
  ],
  relationships: [
    { schemaName: "contact_customer_accounts", kind: "N:1", referencingEntity: "contact", referencedEntity: "account", referencingAttribute: "parentcustomerid", navigationProperty: "parentcustomerid_account", isCustom: false },
    { schemaName: "kcs_contact_Aluno_contact", kind: "N:1", referencingEntity: "contact", referencedEntity: "contact", referencingAttribute: "kcs_aluno", navigationProperty: "kcs_Aluno", isCustom: true },
  ],
};
const sets = { contact: "contacts", account: "accounts" };
const input = { meta: contact, columns: contact.columns, entitySetOf: (t) => sets[t], orgUrl: "https://org.crm2.dynamics.com/" };

test("C# create sets only creatable columns and typed lookups", () => {
  const c = generateCrud("csharp", "create", input);
  assert.match(c, /new Entity\("contact"\)/);
  assert.match(c, /\["firstname"\] = "text"/);
  assert.match(c, /\["parentcustomerid"\] = new EntityReference\("account", Guid.Empty\), \/\/ also: contact/);
  assert.doesNotMatch(c, /"fullname"\] =|"statecode"\] =|"createdon"\] =|"contactid"\] =/);
});

test("C# update can set statecode but not read-only columns", () => {
  const c = generateCrud("csharp", "update", input);
  assert.match(c, /\["statecode"\] = new OptionSetValue\(0\), \/\/ Active/);
  assert.doesNotMatch(c, /"createdon"\] =/);
});

test("Web API binds lookups through the navigation property and entity set", () => {
  const c = generateCrud("webapi", "create", input);
  assert.match(c, /"parentcustomerid_account@odata.bind": "\/accounts\(/);
  assert.match(c, /"kcs_Aluno@odata.bind": "\/contacts\(/);
  assert.match(c, /const baseUrl = "https:\/\/org.crm2.dynamics.com\/api\/data\/v9.2"/);
  assert.match(c, /\$\{baseUrl\}\/contacts`/);
});

test("reads select lookups as _column_value and lists filter active rows", () => {
  const c = generateCrud("xrm", "retrieveMultiple", input);
  assert.match(c, /_parentcustomerid_value/);
  assert.match(c, /\$filter=statecode eq 0/);
  assert.match(c, /\$orderby=createdon desc/);
});

test("needsRefresh flags missing entity sets", () => {
  assert.equal(needsRefresh(input), false);
  assert.equal(needsRefresh({ ...input, meta: { ...contact, entitySetName: undefined }, entitySetOf: () => undefined }), true);
});
