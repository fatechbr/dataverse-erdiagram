export interface EnvironmentInfo {
  name: string;
  url: string;
  isProduction: boolean;
  isManaged: boolean;
  clientId?: string;
  tenantId?: string;
  /** The secret is never sent to the browser; this only tells whether one exists */
  hasSecret?: boolean;
}

export interface EnvironmentInput {
  name: string;
  url: string;
  tenantId: string;
  clientId: string;
  /** Blank when editing = keep the current one */
  clientSecret: string;
  isProduction: boolean;
  isManaged: boolean;
}

export interface EntitySummary {
  logicalName: string;
  displayName: string;
  schemaName: string;
  isCustom: boolean;
  metadataId: string;
  /** Web API collection name, e.g. "contacts" (missing in lists cached before it was added) */
  entitySetName?: string;
}

export interface SolutionSummary {
  id: string;
  uniqueName: string;
  friendlyName: string;
  isManaged: boolean;
  version?: string;
}

interface OptionItem {
  value: number;
  label: string;
}

export interface OptionSetInfo {
  /** Name of the global option set, or "<table>_<column>" for a local one */
  name: string;
  isGlobal: boolean;
  options: OptionItem[];
}

export interface ColumnMeta {
  logicalName: string;
  schemaName: string;
  displayName: string;
  /** E.g. StringType, DateTimeType, LookupType, PicklistType ... (without the "Type" suffix) */
  type: string;
  isCustom: boolean;
  isPrimaryId: boolean;
  isPrimaryName: boolean;
  required: "None" | "SystemRequired" | "ApplicationRequired" | "Recommended";
  /** Can be set on create / update (missing in older snapshots: treat as true) */
  validForCreate?: boolean;
  validForUpdate?: boolean;
  maxLength?: number;
  format?: string;
  /** Lookup/Customer/Owner: target tables. More than one => polymorphic */
  targets?: string[];
  optionSet?: OptionSetInfo;
}

export interface RelationshipMeta {
  schemaName: string;
  kind: "1:N" | "N:1" | "N:N";
  /** For 1:N / N:1: the "one" table (referenced) and the "many" table (referencing) */
  referencedEntity?: string;
  referencingEntity?: string;
  referencingAttribute?: string;
  /** N:1 only: single-valued navigation property used by the Web API (@odata.bind), e.g. "parentcustomerid_account" */
  navigationProperty?: string;
  /** For N:N */
  entity1?: string;
  entity2?: string;
  intersectEntity?: string;
  isCustom: boolean;
}

export interface EntityMeta {
  logicalName: string;
  schemaName: string;
  displayName: string;
  isCustom: boolean;
  primaryIdAttribute: string;
  primaryNameAttribute?: string;
  /** Web API collection name, e.g. "contacts" (missing in older snapshots) */
  entitySetName?: string;
  columns: ColumnMeta[];
  /** All relationships the table takes part in */
  relationships: RelationshipMeta[];
  fetchedAt: string;
}

export type ColumnFilter = "all" | "custom" | "system";

export interface DiagramSettings {
  columnFilter: ColumnFilter;
  /** Hides createdon, modifiedon, createdby, modifiedby, ownerid, etc. */
  hideAudit: boolean;
  showOptions: boolean;
  /** Show only lookups/choices/keys inside the card (compact) */
  onlyKeyColumns: boolean;
}

export interface DiagramFile {
  format: "dataverse-erdiagram";
  version: 1;
  name: string;
  environment: string;
  solution?: string;
  createdAt: string;
  updatedAt: string;
  settings: DiagramSettings;
  /** Tables included in the diagram (logical names) */
  tables: string[];
  /** Abstracted tables: shown only as a box (no columns) */
  compact?: string[];
  positions: Record<string, { x: number; y: number }>;
  /** Metadata at save time (allows opening offline and diffing) */
  snapshot: Record<string, EntityMeta>;
}
