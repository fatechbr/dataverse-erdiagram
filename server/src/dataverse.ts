import type {
  ColumnMeta,
  EntityMeta,
  EntitySummary,
  OptionSetInfo,
  RelationshipMeta,
  SolutionSummary,
} from "../../shared/types";
import type { EnvConfig } from "./config";

const API = "/api/data/v9.2";
const TTL_MS = 10 * 60 * 1000;

interface CacheItem<T> {
  at: number;
  value: T;
}

/** Limita requisições simultâneas ao Dataverse. */
class Limiter {
  private active = 0;
  private queue: (() => void)[] = [];
  constructor(private max: number) {}
  async run<T>(fn: () => Promise<T>): Promise<T> {
    if (this.active >= this.max) await new Promise<void>((r) => this.queue.push(r));
    this.active++;
    try {
      return await fn();
    } finally {
      this.active--;
      this.queue.shift()?.();
    }
  }
}

function label(l: any): string {
  return l?.UserLocalizedLabel?.Label ?? l?.LocalizedLabels?.[0]?.Label ?? "";
}

function stripType(t?: string): string {
  if (!t) return "Unknown";
  return t.replace(/Type$/, "");
}

export class DataverseClient {
  private token?: { value: string; exp: number };
  private limiter = new Limiter(8);
  private entityList?: CacheItem<EntitySummary[]>;
  private entities = new Map<string, CacheItem<EntityMeta>>();
  private inflight = new Map<string, Promise<EntityMeta>>();

  constructor(public env: EnvConfig) {}

  /** Testa credenciais e acesso à Web API (WhoAmI). */
  async test(): Promise<{ organizationId: string }> {
    const r = await this.get<{ OrganizationId: string }>("/WhoAmI");
    return { organizationId: r.OrganizationId };
  }

  private async getToken(): Promise<string> {
    if (this.token && this.token.exp > Date.now() + 60_000) return this.token.value;
    const res = await fetch(`https://login.microsoftonline.com/${this.env.tenantId}/oauth2/v2.0/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "client_credentials",
        client_id: this.env.clientId,
        client_secret: this.env.clientSecret,
        scope: `${this.env.url}/.default`,
      }),
    });
    const json: any = await res.json();
    if (!res.ok) throw new Error(`Falha de autenticação (${this.env.name}): ${json.error_description ?? res.statusText}`);
    this.token = { value: json.access_token, exp: Date.now() + json.expires_in * 1000 };
    return this.token.value;
  }

  private async get<T = any>(pathAndQuery: string): Promise<T> {
    return this.limiter.run(async () => {
      for (let attempt = 0; attempt < 4; attempt++) {
        const token = await this.getToken();
        const res = await fetch(`${this.env.url}${API}${pathAndQuery}`, {
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: "application/json",
            "OData-MaxVersion": "4.0",
            "OData-Version": "4.0",
          },
        });
        if (res.status === 429 || res.status >= 500) {
          const wait = Number(res.headers.get("Retry-After") ?? 2) * 1000;
          await new Promise((r) => setTimeout(r, wait * (attempt + 1)));
          continue;
        }
        if (!res.ok) {
          const body = await res.text();
          throw new Error(`Dataverse ${res.status} em ${pathAndQuery.slice(0, 120)}: ${body.slice(0, 300)}`);
        }
        return (await res.json()) as T;
      }
      throw new Error(`Dataverse indisponível: ${pathAndQuery.slice(0, 120)}`);
    });
  }

  private async getAll<T = any>(pathAndQuery: string): Promise<T[]> {
    const out: T[] = [];
    let page: any = await this.get(pathAndQuery);
    out.push(...page.value);
    while (page["@odata.nextLink"]) {
      const next = page["@odata.nextLink"] as string;
      page = await this.get(next.slice(next.indexOf(API) + API.length));
      out.push(...page.value);
    }
    return out;
  }

  async listEntities(force = false): Promise<EntitySummary[]> {
    if (!force && this.entityList && Date.now() - this.entityList.at < TTL_MS) return this.entityList.value;
    const rows = await this.getAll(
      `/EntityDefinitions?$select=LogicalName,SchemaName,DisplayName,IsCustomEntity,MetadataId&$filter=IsPrivate eq false`,
    );
    const value: EntitySummary[] = rows
      .map((r: any) => ({
        logicalName: r.LogicalName,
        schemaName: r.SchemaName,
        displayName: label(r.DisplayName) || r.LogicalName,
        isCustom: !!r.IsCustomEntity,
        metadataId: r.MetadataId,
      }))
      .sort((a, b) => a.logicalName.localeCompare(b.logicalName));
    this.entityList = { at: Date.now(), value };
    return value;
  }

  async listSolutions(): Promise<SolutionSummary[]> {
    const rows = await this.getAll(
      `/solutions?$select=solutionid,uniquename,friendlyname,ismanaged,version&$filter=isvisible eq true&$orderby=friendlyname asc`,
    );
    return rows.map((r: any) => ({
      id: r.solutionid,
      uniqueName: r.uniquename,
      friendlyName: r.friendlyname,
      isManaged: !!r.ismanaged,
      version: r.version,
    }));
  }

  /** Tabelas (logical names) contidas em uma solution (componenttype 1 = Entity). */
  async solutionEntities(solutionId: string): Promise<string[]> {
    if (!/^[0-9a-fA-F-]{36}$/.test(solutionId)) throw new Error("solutionId inválido");
    const comps = await this.getAll(
      `/solutioncomponents?$select=objectid&$filter=_solutionid_value eq ${solutionId} and componenttype eq 1`,
    );
    const ids = new Set(comps.map((c: any) => String(c.objectid).toLowerCase()));
    const all = await this.listEntities();
    return all.filter((e) => ids.has(e.metadataId.toLowerCase())).map((e) => e.logicalName);
  }

  async getEntity(logicalName: string, force = false): Promise<EntityMeta> {
    if (!/^[a-z0-9_]+$/i.test(logicalName)) throw new Error("Nome de tabela inválido");
    const key = logicalName.toLowerCase();
    const cached = this.entities.get(key);
    if (!force && cached && Date.now() - cached.at < TTL_MS) return cached.value;
    const running = this.inflight.get(key);
    if (running) return running;
    const p = this.fetchEntity(key)
      .then((v) => {
        this.entities.set(key, { at: Date.now(), value: v });
        return v;
      })
      .finally(() => this.inflight.delete(key));
    this.inflight.set(key, p);
    return p;
  }

  private async fetchEntity(ln: string): Promise<EntityMeta> {
    const base = `/EntityDefinitions(LogicalName='${ln}')`;
    const cast = (t: string) => `${base}/Attributes/Microsoft.Dynamics.CRM.${t}`;

    const [def, attrs, lookups, picklists, multis, statuses, states, bools, oneToMany, manyToOne, manyToMany] =
      await Promise.all([
        this.get(`${base}?$select=LogicalName,SchemaName,DisplayName,IsCustomEntity,PrimaryIdAttribute,PrimaryNameAttribute`),
        this.getAll(
          `${base}/Attributes?$select=LogicalName,SchemaName,DisplayName,AttributeTypeName,IsCustomAttribute,IsPrimaryId,IsPrimaryName,RequiredLevel,AttributeOf,IsValidForRead&$filter=AttributeOf eq null`,
        ),
        this.getAll(`${cast("LookupAttributeMetadata")}?$select=LogicalName,Targets`),
        this.getAll(`${cast("PicklistAttributeMetadata")}?$select=LogicalName&$expand=OptionSet`),
        this.getAll(`${cast("MultiSelectPicklistAttributeMetadata")}?$select=LogicalName&$expand=OptionSet`),
        this.getAll(`${cast("StatusAttributeMetadata")}?$select=LogicalName&$expand=OptionSet`),
        this.getAll(`${cast("StateAttributeMetadata")}?$select=LogicalName&$expand=OptionSet`),
        this.getAll(`${cast("BooleanAttributeMetadata")}?$select=LogicalName&$expand=OptionSet`),
        this.getAll(
          `${base}/OneToManyRelationships?$select=SchemaName,ReferencedEntity,ReferencingEntity,ReferencingAttribute,IsCustomRelationship`,
        ),
        this.getAll(
          `${base}/ManyToOneRelationships?$select=SchemaName,ReferencedEntity,ReferencingEntity,ReferencingAttribute,IsCustomRelationship`,
        ),
        this.getAll(
          `${base}/ManyToManyRelationships?$select=SchemaName,Entity1LogicalName,Entity2LogicalName,IntersectEntityName,IsCustomRelationship`,
        ),
      ]);

    const targets = new Map<string, string[]>(lookups.map((l: any) => [l.LogicalName, l.Targets ?? []]));

    const toOptionSet = (colName: string, os: any, boolean = false): OptionSetInfo | undefined => {
      if (!os) return undefined;
      const isGlobal = !!os.IsGlobal;
      const name = isGlobal && os.Name ? os.Name : `${ln}_${colName}`;
      let options: { value: number; label: string }[] = [];
      if (boolean) {
        options = [os.FalseOption, os.TrueOption]
          .filter(Boolean)
          .map((o: any) => ({ value: o.Value, label: label(o.Label) }));
      } else {
        options = (os.Options ?? []).map((o: any) => ({ value: o.Value, label: label(o.Label) }));
      }
      return { name, isGlobal, options };
    };

    const optionSets = new Map<string, OptionSetInfo | undefined>();
    for (const a of picklists) optionSets.set(a.LogicalName, toOptionSet(a.LogicalName, a.OptionSet));
    for (const a of multis) optionSets.set(a.LogicalName, toOptionSet(a.LogicalName, a.OptionSet));
    for (const a of statuses) optionSets.set(a.LogicalName, toOptionSet(a.LogicalName, a.OptionSet));
    for (const a of states) optionSets.set(a.LogicalName, toOptionSet(a.LogicalName, a.OptionSet));
    for (const a of bools) optionSets.set(a.LogicalName, toOptionSet(a.LogicalName, a.OptionSet, true));

    const columns: ColumnMeta[] = attrs
      .filter((a: any) => a.AttributeTypeName?.Value !== "VirtualType" || optionSets.has(a.LogicalName))
      .map((a: any) => {
        const col: ColumnMeta = {
          logicalName: a.LogicalName,
          schemaName: a.SchemaName,
          displayName: label(a.DisplayName) || a.LogicalName,
          type: stripType(a.AttributeTypeName?.Value),
          isCustom: !!a.IsCustomAttribute,
          isPrimaryId: !!a.IsPrimaryId,
          isPrimaryName: !!a.IsPrimaryName,
          required: a.RequiredLevel?.Value ?? "None",
        };
        const t = targets.get(a.LogicalName);
        if (t) col.targets = t.filter((x) => x && x !== "none");
        const os = optionSets.get(a.LogicalName);
        if (os) col.optionSet = os;
        return col;
      })
      .sort((a, b) => Number(b.isPrimaryId) - Number(a.isPrimaryId) || a.logicalName.localeCompare(b.logicalName));

    const rels: RelationshipMeta[] = [];
    const seen = new Set<string>();
    for (const r of oneToMany) {
      seen.add(r.SchemaName + ":1:N");
      rels.push({
        schemaName: r.SchemaName,
        kind: "1:N",
        referencedEntity: r.ReferencedEntity,
        referencingEntity: r.ReferencingEntity,
        referencingAttribute: r.ReferencingAttribute,
        isCustom: !!r.IsCustomRelationship,
      });
    }
    for (const r of manyToOne) {
      rels.push({
        schemaName: r.SchemaName,
        kind: "N:1",
        referencedEntity: r.ReferencedEntity,
        referencingEntity: r.ReferencingEntity,
        referencingAttribute: r.ReferencingAttribute,
        isCustom: !!r.IsCustomRelationship,
      });
    }
    for (const r of manyToMany) {
      rels.push({
        schemaName: r.SchemaName,
        kind: "N:N",
        entity1: r.Entity1LogicalName,
        entity2: r.Entity2LogicalName,
        intersectEntity: r.IntersectEntityName,
        isCustom: !!r.IsCustomRelationship,
      });
    }

    return {
      logicalName: def.LogicalName,
      schemaName: def.SchemaName,
      displayName: label(def.DisplayName) || def.LogicalName,
      isCustom: !!def.IsCustomEntity,
      primaryIdAttribute: def.PrimaryIdAttribute,
      primaryNameAttribute: def.PrimaryNameAttribute,
      columns,
      relationships: rels,
      fetchedAt: new Date().toISOString(),
    };
  }
}
