export interface EnvironmentInfo {
  name: string;
  url: string;
  isProduction: boolean;
  isManaged: boolean;
  clientId?: string;
  tenantId?: string;
  /** O secret nunca é enviado ao browser; só indica se existe */
  hasSecret?: boolean;
}

export interface EnvironmentInput {
  name: string;
  url: string;
  tenantId: string;
  clientId: string;
  /** Em branco ao editar = manter o atual */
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
}

export interface SolutionSummary {
  id: string;
  uniqueName: string;
  friendlyName: string;
  isManaged: boolean;
  version?: string;
}

export interface OptionItem {
  value: number;
  label: string;
}

export interface OptionSetInfo {
  /** Nome do global option set, ou "<tabela>_<coluna>" para local */
  name: string;
  isGlobal: boolean;
  options: OptionItem[];
}

export interface ColumnMeta {
  logicalName: string;
  schemaName: string;
  displayName: string;
  /** Ex.: StringType, DateTimeType, LookupType, PicklistType ... (sem o sufixo "Type") */
  type: string;
  isCustom: boolean;
  isPrimaryId: boolean;
  isPrimaryName: boolean;
  required: "None" | "SystemRequired" | "ApplicationRequired" | "Recommended";
  maxLength?: number;
  format?: string;
  /** Lookup/Customer/Owner: tabelas alvo. Mais de uma => polimórfico */
  targets?: string[];
  optionSet?: OptionSetInfo;
}

export interface RelationshipMeta {
  schemaName: string;
  kind: "1:N" | "N:1" | "N:N";
  /** Para 1:N / N:1: tabela "um" (referenced) e tabela "muitos" (referencing) */
  referencedEntity?: string;
  referencingEntity?: string;
  referencingAttribute?: string;
  /** Para N:N */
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
  columns: ColumnMeta[];
  /** Todos os relacionamentos em que a tabela participa */
  relationships: RelationshipMeta[];
  fetchedAt: string;
}

export type ColumnFilter = "all" | "custom" | "system";

export interface DiagramSettings {
  columnFilter: ColumnFilter;
  /** Esconde createdon, modifiedon, createdby, modifiedby, ownerid etc. */
  hideAudit: boolean;
  showOptions: boolean;
  /** Mostrar somente lookups/choices/chaves dentro do cartão (compacto) */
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
  /** Tabelas incluídas no diagrama (logical names) */
  tables: string[];
  /** Tabelas abstraídas: aparecem só como um quadrado (sem colunas) */
  compact?: string[];
  positions: Record<string, { x: number; y: number }>;
  /** Metadados no momento do salvamento (permite abrir offline e comparar) */
  snapshot: Record<string, EntityMeta>;
}
