import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  getNodesBounds,
  getViewportForBounds,
  useNodesState,
  useReactFlow,
  type Edge,
} from "@xyflow/react";
import { toPng } from "html-to-image";
import {
  AlertTriangle,
  Download,
  FolderOpen,
  Image as ImageIcon,
  LayoutGrid,
  Loader2,
  RefreshCw,
  Save,
  Trash2,
  X,
} from "lucide-react";
import type {
  ColumnFilter,
  DiagramFile,
  DiagramSettings,
  EntityMeta,
  EntitySummary,
  EnvironmentInfo,
  SolutionSummary,
} from "../../shared/types";
import { api, type SavedDiagramInfo } from "./api";
import { Autocomplete } from "./components/Autocomplete";
import { ActionsCtx, TableNode, type TableFlowNode } from "./components/TableNode";
import { BASE_TABLES, buildEdges, DEFAULT_SETTINGS, diffEntity, isPolymorphic, visibleColumns, type EntityDiff } from "./lib/diagram";
import { download, toMarkdown, toMermaid } from "./lib/export";
import { layoutGraph } from "./lib/layout";

const nodeTypes = { table: TableNode };
const slug = (s: string) => s.trim().replace(/[^a-zA-Z0-9_\-. ]+/g, "_").replace(/\s+/g, "-") || "diagrama";

function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-6" onMouseDown={onClose}>
      <div
        className={`flex max-h-[85vh] w-full flex-col rounded-2xl border border-slate-700 bg-[#0b1220] shadow-2xl ${wide ? "max-w-4xl" : "max-w-xl"}`}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3">
          <h3 className="text-sm font-semibold text-white">{title}</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-white">
            <X size={16} />
          </button>
        </div>
        <div className="overflow-auto p-5">{children}</div>
      </div>
    </div>
  );
}

function Btn({ children, onClick, disabled, title, primary }: { children: React.ReactNode; onClick?: () => void; disabled?: boolean; title?: string; primary?: boolean }) {
  return (
    <button
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium transition disabled:opacity-40 ${
        primary ? "bg-indigo-600 text-white hover:bg-indigo-500" : "border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800"
      }`}
    >
      {children}
    </button>
  );
}

function Segmented<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="grid grid-flow-col rounded-lg border border-slate-700 bg-slate-900 p-0.5">
      {options.map(([v, l]) => (
        <button key={v} onClick={() => onChange(v)} className={`rounded-md px-2 py-1 text-[12px] ${value === v ? "bg-indigo-600 text-white" : "text-slate-400 hover:text-slate-200"}`}>
          {l}
        </button>
      ))}
    </div>
  );
}

function Check({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-slate-300">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="accent-indigo-500" />
      {label}
    </label>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2 border-b border-slate-800 px-4 py-3">
      <div className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-500">{title}</div>
      {children}
    </div>
  );
}

function Inner() {
  const rf = useReactFlow();
  const [envs, setEnvs] = useState<EnvironmentInfo[]>([]);
  const [env, setEnv] = useState("");
  const [entities, setEntities] = useState<EntitySummary[]>([]);
  const [solutions, setSolutions] = useState<SolutionSummary[]>([]);
  const [solution, setSolution] = useState<SolutionSummary | undefined>();
  const [name, setName] = useState("Novo diagrama");
  const [tables, setTables] = useState<string[]>([]);
  const [meta, setMeta] = useState<Record<string, EntityMeta>>({});
  const [settings, setSettings] = useState<DiagramSettings>(DEFAULT_SETTINGS);
  const [depth, setDepth] = useState(1);
  const [ignoreBase, setIgnoreBase] = useState(true);
  const [colSearch, setColSearch] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [compact, setCompact] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<null | "open" | "mermaid" | "markdown" | "diff">(null);
  const [saved, setSaved] = useState<SavedDiagramInfo[]>([]);
  const [diffs, setDiffs] = useState<EntityDiff[]>([]);
  const [incomingQ, setIncomingQ] = useState("");
  const [nodes, setNodes, onNodesChange] = useNodesState<TableFlowNode>([]);
  const posRef = useRef<Record<string, { x: number; y: number }>>({});
  const createdAt = useRef(new Date().toISOString());
  const fileInput = useRef<HTMLInputElement>(null);

  const fail = (e: unknown) => setError(e instanceof Error ? e.message : String(e));

  // ---- ambientes ----
  useEffect(() => {
    api.environments().then((e) => {
      setEnvs(e);
      if (e.length) setEnv(e[0].name);
    }, fail);
  }, []);

  useEffect(() => {
    if (!env) return;
    setEntities([]);
    setSolutions([]);
    setSolution(undefined);
    setBusy("Carregando tabelas e solutions de " + env + "…");
    Promise.all([api.entities(env), api.solutions(env)])
      .then(([e, s]) => {
        setEntities(e);
        setSolutions(s);
      })
      .catch(fail)
      .finally(() => setBusy(null));
  }, [env]);

  const envInfo = envs.find((e) => e.name === env);
  const entityMap = useMemo(() => new Map(entities.map((e) => [e.logicalName, e])), [entities]);

  // ---- sincroniza nós do React Flow com o estado ----
  const inDiagram = useMemo(() => new Set(tables), [tables]);
  useEffect(() => {
    setNodes((prev) =>
      tables
        .filter((t) => meta[t])
        .map((t) => {
          const old = prev.find((n) => n.id === t);
          return {
            id: t,
            type: "table" as const,
            position: old?.position ?? posRef.current[t] ?? { x: 0, y: 0 },
            data: { meta: meta[t], settings, inDiagram, search: colSearch, compact: compact.has(t) },
            measured: old?.measured,
            selected: old?.selected,
          };
        }),
    );
  }, [tables, meta, settings, inDiagram, colSearch, compact, setNodes]);

  const diagramEdges = useMemo(() => buildEdges(tables, meta, settings), [tables, meta, settings]);
  const edges: Edge[] = useMemo(
    () =>
      diagramEdges.map((e) => {
        const dim = selected && e.source !== selected && e.target !== selected;
        const color = e.kind === "N:N" ? "#34d399" : e.polymorphic ? "#f59e0b" : "#8b5cf6";
        return {
          id: e.id,
          source: e.source,
          target: e.target,
          sourceHandle: e.column ?? "in",
          targetHandle: "in",
          type: "default",
          label: e.kind === "N:N" ? e.label : `N:1 · ${e.label}`,
          labelBgPadding: [6, 3] as [number, number],
          labelBgBorderRadius: 6,
          animated: !dim && !!selected,
          style: { stroke: color, strokeWidth: dim ? 1 : 1.8, opacity: dim ? 0.18 : 1, strokeDasharray: e.polymorphic || e.kind === "N:N" ? "6 4" : undefined },
          markerEnd: { type: MarkerType.ArrowClosed, color },
          markerStart: e.kind === "N:N" ? { type: MarkerType.ArrowClosed, color } : undefined,
        };
      }),
    [diagramEdges, selected],
  );

  // ---- layout ----
  const estimate = (m: EntityMeta) => {
    if (compact.has(m.logicalName)) return 64;
    const cols = visibleColumns(m, settings);
    return Math.min(60 + cols.length * 30 + cols.filter((c) => c.targets?.length).length * 14, 560);
  };

  const autoLayout = useCallback(() => {
    const pos = layoutGraph(
      nodes.map((n) => ({ id: n.id, width: 330, height: n.measured?.height ?? estimate(n.data.meta) })),
      diagramEdges,
    );
    setNodes((ns) => ns.map((n) => ({ ...n, position: pos[n.id] ?? n.position })));
    setTimeout(() => rf.fitView({ padding: 0.15, duration: 400 }), 60);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodes, diagramEdges, rf, settings]);

  // ---- adicionar tabelas ----
  const ensureMeta = async (names: string[], refresh = false): Promise<EntityMeta[]> => {
    const need = refresh ? names : names.filter((n) => !meta[n]);
    const got: EntityMeta[] = [];
    if (need.length) {
      const r = await api.batch(env, need, refresh);
      got.push(...r.entities);
      if (r.errors.length) setError(`Falha ao carregar: ${r.errors.map((e) => `${e.name} (${e.error.slice(0, 80)})`).join("; ")}`);
      setMeta((m) => ({ ...m, ...Object.fromEntries(r.entities.map((e) => [e.logicalName, e])) }));
    }
    return names.flatMap((n) => meta[n] ?? got.find((g) => g.logicalName === n) ?? []);
  };

  const addTables = async (names: string[], withDepth = 0, label = "Carregando tabelas…") => {
    if (!env) return;
    setBusy(label);
    setError(null);
    try {
      const visited = new Set(tables);
      const toAdd: string[] = [];
      const local: Record<string, EntityMeta> = { ...meta };
      let frontier = names.filter((n) => !visited.has(n));
      frontier.forEach((n) => visited.add(n));
      for (let level = 0; frontier.length; level++) {
        const need = frontier.filter((n) => !local[n]);
        if (need.length) {
          const r = await api.batch(env, need);
          r.entities.forEach((e) => (local[e.logicalName] = e));
          if (r.errors.length) setError(`Falha ao carregar: ${r.errors.map((e) => e.name).join(", ")}`);
        }
        const ok = frontier.filter((n) => local[n]);
        toAdd.push(...ok);
        if (level >= withDepth) break;
        const next = new Set<string>();
        for (const n of ok)
          for (const c of local[n].columns) {
            if (!c.targets?.length) continue;
            if (!visibleColumns({ ...local[n], columns: [c] }, settings).length) continue;
            for (const t of c.targets) if (!visited.has(t) && !(ignoreBase && BASE_TABLES.has(t))) next.add(t);
          }
        next.forEach((t) => visited.add(t));
        frontier = [...next];
        if (toAdd.length + frontier.length > 120 && !window.confirm(`Isso vai adicionar mais de ${toAdd.length + frontier.length} tabelas. Continuar?`)) break;
      }
      if (!toAdd.length) return;
      // posiciona somente as novas
      const all = [...tables, ...toAdd];
      const pos = layoutGraph(
        all.filter((t) => local[t]).map((t) => ({ id: t, width: 330, height: estimate(local[t]) })),
        buildEdges(all, local, settings),
      );
      const existing = nodes.length > 0;
      const maxX = existing ? Math.max(...nodes.map((n) => n.position.x + 340)) : 0;
      const minNewX = Math.min(...toAdd.map((t) => pos[t]?.x ?? 0));
      for (const t of toAdd) {
        const p = pos[t] ?? { x: 0, y: 0 };
        posRef.current[t] = existing ? { x: p.x - minNewX + maxX + 80, y: p.y } : p;
      }
      setMeta(local);
      setTables(all);
      setTimeout(() => rf.fitView({ padding: 0.15, duration: 500 }), 150);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  const loadSolution = async (s: SolutionSummary) => {
    setBusy(`Lendo solution ${s.friendlyName}…`);
    try {
      const names = await api.solutionEntities(env, s.id);
      setSolution(s);
      if (name === "Novo diagrama") setName(s.friendlyName);
      setBusy(null);
      if (!names.length) return setError("A solution não possui tabelas.");
      await addTables(names, 0, `Carregando ${names.length} tabelas da solution…`);
    } catch (e) {
      fail(e);
      setBusy(null);
    }
  };

  const removeTable = (t: string) => {
    setTables((ts) => ts.filter((x) => x !== t));
    setSelected((s) => (s === t ? null : s));
  };

  const toggleCompact = (t: string) =>
    setCompact((s) => {
      const n = new Set(s);
      n.has(t) ? n.delete(t) : n.add(t);
      return n;
    });

  const actions = useMemo(
    () => ({
      toggleCompact,
      add: (ts: string[]) => addTables(ts),
      expand: (t: string) => {
        const m = meta[t];
        if (!m) return;
        const targets = new Set<string>();
        for (const c of visibleColumns(m, settings)) for (const x of c.targets ?? []) if (!inDiagram.has(x) && !(ignoreBase && BASE_TABLES.has(x))) targets.add(x);
        if (!targets.size) return setError(`Sem novas tabelas para expandir a partir de ${t}.`);
        addTables([...targets], 0, `Expandindo ${t}…`);
      },
      remove: removeTable,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [meta, settings, inDiagram, ignoreBase, tables, env, nodes],
  );

  // ---- salvar / abrir / exportar ----
  const buildFile = (): DiagramFile => ({
    format: "dataverse-erdiagram",
    version: 1,
    name,
    environment: env,
    solution: solution?.uniqueName,
    createdAt: createdAt.current,
    updatedAt: new Date().toISOString(),
    settings,
    tables,
    compact: tables.filter((t) => compact.has(t)),
    positions: Object.fromEntries(nodes.map((n) => [n.id, n.position])),
    snapshot: Object.fromEntries(tables.filter((t) => meta[t]).map((t) => [t, meta[t]])),
  });

  const save = async () => {
    try {
      await api.saveDiagram(slug(name), buildFile());
      setError(null);
      setBusy(`Salvo em diagrams/${slug(name)}.json`);
      setTimeout(() => setBusy(null), 1600);
    } catch (e) {
      fail(e);
    }
  };

  const loadFile = (d: DiagramFile) => {
    if (d.format !== "dataverse-erdiagram") return setError("Arquivo não é um diagrama válido.");
    posRef.current = d.positions;
    createdAt.current = d.createdAt;
    setName(d.name);
    setSettings({ ...DEFAULT_SETTINGS, ...d.settings });
    setMeta(d.snapshot);
    setCompact(new Set(d.compact ?? []));
    setTables(d.tables.filter((t) => d.snapshot[t]));
    setNodes([]);
    if (envs.some((e) => e.name === d.environment)) setEnv(d.environment);
    setSolution(undefined);
    setDialog(null);
    setTimeout(() => rf.fitView({ padding: 0.15, duration: 400 }), 200);
  };

  const openDialog = async () => {
    try {
      setSaved(await api.listDiagrams());
      setDialog("open");
    } catch (e) {
      fail(e);
    }
  };

  const resync = async () => {
    if (!tables.length) return;
    setBusy("Re-sincronizando com o Dataverse…");
    try {
      const r = await api.batch(env, tables, true);
      const found: EntityDiff[] = [];
      for (const n of r.entities) {
        const d = diffEntity(meta[n.logicalName], n);
        if (d) found.push(d);
      }
      setMeta((m) => ({ ...m, ...Object.fromEntries(r.entities.map((e) => [e.logicalName, e])) }));
      const gone = r.errors.map((e) => `${e.name}: ${e.error.slice(0, 100)}`);
      setDiffs(found);
      if (gone.length) setError("Tabelas não encontradas/erro: " + gone.join("; "));
      setDialog("diff");
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  const exportPng = async () => {
    const list = rf.getNodes();
    if (!list.length) return;
    const b = getNodesBounds(list);
    const w = Math.min(Math.ceil(b.width) + 160, 9000);
    const h = Math.min(Math.ceil(b.height) + 160, 9000);
    const vp = getViewportForBounds(b, w, h, 0.1, 2, 0.05);
    setBusy("Gerando imagem…");
    try {
      const url = await toPng(document.querySelector(".react-flow__viewport") as HTMLElement, {
        backgroundColor: "#070b14",
        width: w,
        height: h,
        style: { width: `${w}px`, height: `${h}px`, transform: `translate(${vp.x}px, ${vp.y}px) scale(${vp.zoom})` },
      });
      const a = document.createElement("a");
      a.href = url;
      a.download = `${slug(name)}.png`;
      a.click();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  const mermaid = useMemo(() => (dialog === "mermaid" ? toMermaid(tables, meta, settings, compact) : ""), [dialog, tables, meta, settings, compact]);
  const markdown = useMemo(
    () => (dialog === "markdown" ? toMarkdown({ name, environment: env, solution: solution?.uniqueName, tables, meta, settings, compact }) : ""),
    [dialog, name, env, solution, tables, meta, settings, compact],
  );

  // ---- itens de autocomplete ----
  const entityItems = useMemo(
    () =>
      entities
        .filter((e) => !inDiagram.has(e.logicalName))
        .map((e) => ({ key: e.logicalName, primary: e.displayName, secondary: e.logicalName, badge: e.isCustom ? "custom" : "system", search: `${e.displayName} ${e.logicalName}` })),
    [entities, inDiagram],
  );
  const solutionItems = useMemo(
    () => solutions.map((s) => ({ key: s.id, primary: s.friendlyName, secondary: s.uniqueName, badge: s.isManaged ? "managed" : "unmanaged", search: `${s.friendlyName} ${s.uniqueName}` })),
    [solutions],
  );

  const sel = selected ? meta[selected] : undefined;
  const incoming = useMemo(() => {
    if (!sel) return [];
    const q = incomingQ.toLowerCase();
    return sel.relationships
      .filter((r) => r.kind === "1:N" && r.referencedEntity === sel.logicalName && r.referencingEntity && !inDiagram.has(r.referencingEntity))
      .filter((r) => !/^(createdby|modifiedby|createdonbehalfby|modifiedonbehalfby|ownerid|owninguser|owningteam)$/.test(r.referencingAttribute ?? ""))
      .filter((r) => !q || `${r.referencingEntity} ${r.referencingAttribute}`.includes(q))
      .slice(0, 80);
  }, [sel, inDiagram, incomingQ]);

  const set = <K extends keyof DiagramSettings>(k: K, v: DiagramSettings[K]) => setSettings((s) => ({ ...s, [k]: v }));

  return (
    <ActionsCtx.Provider value={actions}>
      <div className="flex h-full">
        {/* Sidebar */}
        <aside className="flex w-[340px] shrink-0 flex-col border-r border-slate-800 bg-[#0a101d]">
          <div className="border-b border-slate-800 px-4 py-3">
            <div className="flex items-center gap-2">
              <div className="grid h-7 w-7 place-items-center rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 text-white">
                <LayoutGrid size={15} />
              </div>
              <div>
                <div className="text-[13px] font-semibold text-white">Dataverse ER Diagram</div>
                <div className="text-[10.5px] text-slate-500">Modelagem visual de tabelas</div>
              </div>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto">
            <Section title="Ambiente">
              <div className="flex gap-1.5">
                {envs.map((e) => (
                  <button
                    key={e.name}
                    onClick={() => setEnv(e.name)}
                    className={`flex-1 rounded-lg border px-2 py-1.5 text-[12px] uppercase ${
                      env === e.name ? (e.isProduction ? "border-rose-500 bg-rose-600/20 text-rose-200" : "border-indigo-500 bg-indigo-600/25 text-white") : "border-slate-700 text-slate-400 hover:bg-slate-800"
                    }`}
                  >
                    {e.name}
                  </button>
                ))}
              </div>
              {envInfo?.isProduction && <div className="text-[11px] text-rose-300">Produção (somente leitura de metadados).</div>}
            </Section>

            <Section title="Adicionar tabela (autocomplete)">
              <Autocomplete
                items={entityItems}
                disabled={!entities.length}
                placeholder={entities.length ? `Buscar entre ${entities.length} tabelas…` : "Carregando…"}
                onPick={(it) => addTables([it.key], depth, `Adicionando ${it.key}…`)}
                keepOpen
              />
              <div className="flex items-center gap-2 text-slate-400">
                <span>Seguir lookups até nível</span>
                <select value={depth} onChange={(e) => setDepth(Number(e.target.value))} className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-slate-200">
                  {[0, 1, 2, 3].map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <Check checked={ignoreBase} onChange={setIgnoreBase} label="Ignorar tabelas base (systemuser, team, businessunit…)" />
            </Section>

            <Section title="Carregar solution">
              <Autocomplete items={solutionItems} disabled={!solutions.length} placeholder="Buscar solution…" onPick={(it) => loadSolution(solutions.find((s) => s.id === it.key)!)} />
              {solution && <div className="text-[11px] text-slate-400">Carregada: <span className="text-slate-200">{solution.friendlyName}</span></div>}
            </Section>

            <Section title="Colunas exibidas">
              <Segmented<ColumnFilter>
                value={settings.columnFilter}
                onChange={(v) => set("columnFilter", v)}
                options={[
                  ["all", "Todas"],
                  ["custom", "Custom"],
                  ["system", "Sistema"],
                ]}
              />
              <Check checked={settings.hideAudit} onChange={(v) => set("hideAudit", v)} label="Ocultar auditoria (createdon, owner, modifiedby…)" />
              <Check checked={settings.onlyKeyColumns} onChange={(v) => set("onlyKeyColumns", v)} label="Só chaves, lookups e choices" />
              <Check checked={settings.showOptions} onChange={(v) => set("showOptions", v)} label="Expandir opções dos choices" />
              <input
                value={colSearch}
                onChange={(e) => setColSearch(e.target.value)}
                placeholder="Destacar coluna…"
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 outline-none placeholder:text-slate-500 focus:border-indigo-500"
              />
            </Section>

            <Section title={`No diagrama (${tables.length})`}>
              <div className="max-h-56 space-y-0.5 overflow-auto">
                {tables.map((t) => (
                  <div key={t} className={`group flex items-center justify-between rounded px-2 py-1 ${selected === t ? "bg-indigo-600/25" : "hover:bg-slate-800/60"}`}>
                    <button
                      className="mono min-w-0 truncate text-left text-[11.5px] text-slate-300"
                      onClick={() => {
                        setSelected(t);
                        const n = rf.getNode(t);
                        if (n) rf.fitView({ nodes: [n], duration: 400, maxZoom: 1, padding: 0.4 });
                      }}
                    >
                      {t}
                    </button>
                    <button className="text-slate-600 opacity-0 hover:text-rose-400 group-hover:opacity-100" onClick={() => removeTable(t)}>
                      <X size={13} />
                    </button>
                  </div>
                ))}
                {!tables.length && <div className="text-slate-500">Adicione tabelas ou carregue uma solution.</div>}
              </div>
              {tables.length > 0 && (
                <button className="text-[11px] text-slate-500 hover:text-rose-400" onClick={() => window.confirm("Limpar diagrama?") && (setTables([]), setNodes([]), setSelected(null))}>
                  Limpar diagrama
                </button>
              )}
            </Section>
          </div>
        </aside>

        {/* Canvas */}
        <main className="relative min-w-0 flex-1">
          <div className="absolute left-3 right-3 top-3 z-10 flex items-center gap-2 rounded-xl border border-slate-800 bg-[#0a101d]/90 px-3 py-2 backdrop-blur">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-64 rounded-md bg-transparent px-2 py-1 text-[14px] font-semibold text-white outline-none hover:bg-slate-800 focus:bg-slate-800"
            />
            <div className="mx-1 h-5 w-px bg-slate-800" />
            <Btn primary onClick={save} disabled={!tables.length} title="Salvar em diagrams/">
              <Save size={14} /> Salvar
            </Btn>
            <Btn onClick={openDialog}>
              <FolderOpen size={14} /> Abrir
            </Btn>
            <Btn onClick={resync} disabled={!tables.length} title="Recarrega metadados e mostra o que mudou">
              <RefreshCw size={14} /> Re-sincronizar
            </Btn>
            <Btn onClick={autoLayout} disabled={!tables.length}>
              <LayoutGrid size={14} /> Organizar
            </Btn>
            <div className="flex-1" />
            <Btn onClick={() => download(`${slug(name)}.json`, JSON.stringify(buildFile(), null, 2), "application/json")} disabled={!tables.length} title="Estrutura do diagrama">
              <Download size={14} /> JSON
            </Btn>
            <Btn onClick={() => setDialog("markdown")} disabled={!tables.length}>
              <Download size={14} /> Markdown
            </Btn>
            <Btn onClick={() => setDialog("mermaid")} disabled={!tables.length}>
              <Download size={14} /> Mermaid
            </Btn>
            <Btn onClick={exportPng} disabled={!tables.length}>
              <ImageIcon size={14} /> PNG
            </Btn>
          </div>

          {(busy || error) && (
            <div className="absolute bottom-4 left-1/2 z-20 flex max-w-[70%] -translate-x-1/2 items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/95 px-4 py-2 shadow-xl">
              {busy ? <Loader2 size={15} className="animate-spin text-indigo-400" /> : <AlertTriangle size={15} className="text-amber-400" />}
              <span className={busy ? "text-slate-200" : "text-amber-200"}>{busy ?? error}</span>
              {!busy && (
                <button onClick={() => setError(null)} className="text-slate-500 hover:text-white">
                  <X size={14} />
                </button>
              )}
            </div>
          )}

          {!tables.length && (
            <div className="pointer-events-none absolute inset-0 z-0 grid place-items-center text-center text-slate-500">
              <div>
                <LayoutGrid size={40} className="mx-auto mb-3 text-slate-700" />
                <div className="text-[15px] text-slate-300">Comece buscando uma tabela ou carregando uma solution</div>
                <div className="mt-1">Lookups, choices (global/local) e polimórficos aparecem automaticamente.</div>
              </div>
            </div>
          )}

          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            onNodesChange={onNodesChange}
            onNodeClick={(_, n) => setSelected(n.id)}
            onPaneClick={() => setSelected(null)}
            minZoom={0.05}
            maxZoom={2}
            fitView
            proOptions={{ hideAttribution: true }}
          >
            <Background variant={BackgroundVariant.Dots} gap={22} size={1.2} color="#1b2640" />
            <Controls position="bottom-left" />
            <MiniMap pannable zoomable nodeColor="#4f46e5" maskColor="rgba(7,11,20,0.7)" />
          </ReactFlow>
        </main>

        {/* Detalhe da tabela selecionada */}
        {sel && (
          <aside className="flex w-[300px] shrink-0 flex-col border-l border-slate-800 bg-[#0a101d]">
            <div className="border-b border-slate-800 px-4 py-3">
              <div className="flex items-start justify-between">
                <div className="min-w-0">
                  <div className="truncate text-[14px] font-semibold text-white">{sel.displayName}</div>
                  <div className="mono truncate text-[11px] text-slate-400">{sel.logicalName}</div>
                </div>
                <button onClick={() => setSelected(null)} className="text-slate-500 hover:text-white">
                  <X size={15} />
                </button>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-2 text-center text-[11px]">
                <div className="rounded bg-slate-900 py-1.5"><div className="text-[15px] text-white">{sel.columns.length}</div>colunas</div>
                <div className="rounded bg-slate-900 py-1.5"><div className="text-[15px] text-white">{sel.columns.filter((c) => c.targets?.length).length}</div>lookups</div>
                <div className="rounded bg-slate-900 py-1.5"><div className="text-[15px] text-white">{sel.columns.filter((c) => isPolymorphic(c)).length}</div>polimórf.</div>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto">
              <Section title={`Referenciada por (${sel.relationships.filter((r) => r.kind === "1:N").length})`}>
                <input
                  value={incomingQ}
                  onChange={(e) => setIncomingQ(e.target.value.toLowerCase())}
                  placeholder="Filtrar…"
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 outline-none focus:border-indigo-500"
                />
                <div className="space-y-0.5">
                  {incoming.map((r) => (
                    <button key={r.schemaName} onClick={() => addTables([r.referencingEntity!])} className="flex w-full items-center justify-between rounded px-2 py-1 text-left hover:bg-slate-800">
                      <span className="min-w-0">
                        <span className="mono block truncate text-[11.5px] text-slate-200">{r.referencingEntity}</span>
                        <span className="mono block truncate text-[10px] text-slate-500">via {r.referencingAttribute}</span>
                      </span>
                      <span className="text-indigo-400">+</span>
                    </button>
                  ))}
                  {!incoming.length && <div className="text-slate-500">Nada novo para adicionar.</div>}
                </div>
              </Section>
              <Section title="Exibição">
                <Btn onClick={() => toggleCompact(sel.logicalName)}>
                  {compact.has(sel.logicalName) ? "Mostrar colunas" : "Abstrair (só o quadrado)"}
                </Btn>
              </Section>
              <Section title="Dados">
                <div className="space-y-1 text-[11.5px] text-slate-400">
                  <div>PK: <span className="mono text-slate-200">{sel.primaryIdAttribute}</span></div>
                  <div>Nome: <span className="mono text-slate-200">{sel.primaryNameAttribute ?? "-"}</span></div>
                  <div>Atualizado: <span className="text-slate-200">{new Date(sel.fetchedAt).toLocaleString()}</span></div>
                </div>
              </Section>
            </div>
          </aside>
        )}
      </div>

      {dialog === "open" && (
        <Modal title="Abrir diagrama" onClose={() => setDialog(null)}>
          <div className="space-y-2">
            {saved.map((s) => (
              <div key={s.file} className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-2 hover:border-indigo-500/60">
                <button className="min-w-0 flex-1 text-left" onClick={async () => loadFile(await api.getDiagram(s.file))}>
                  <div className="truncate text-slate-100">{s.name}</div>
                  <div className="text-[11px] text-slate-500">
                    {s.environment} · {s.tables} tabelas · {new Date(s.updatedAt).toLocaleString()}
                  </div>
                </button>
                <button
                  className="text-slate-600 hover:text-rose-400"
                  onClick={async () => {
                    if (!window.confirm(`Excluir "${s.name}"?`)) return;
                    await api.deleteDiagram(s.file);
                    setSaved(await api.listDiagrams());
                  }}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
            {!saved.length && <div className="text-slate-500">Nenhum diagrama salvo ainda.</div>}
            <div className="pt-2">
              <Btn onClick={() => fileInput.current?.click()}>
                <FolderOpen size={14} /> Importar arquivo .json
              </Btn>
              <input
                ref={fileInput}
                type="file"
                accept=".json,application/json"
                hidden
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  try {
                    loadFile(JSON.parse(await f.text()));
                  } catch {
                    setError("JSON inválido.");
                    setDialog(null);
                  }
                  e.target.value = "";
                }}
              />
            </div>
          </div>
        </Modal>
      )}

      {(dialog === "mermaid" || dialog === "markdown") && (
        <Modal title={dialog === "mermaid" ? "Mermaid (erDiagram)" : "Markdown"} wide onClose={() => setDialog(null)}>
          <div className="mb-3 flex gap-2">
            <Btn primary onClick={() => navigator.clipboard.writeText(dialog === "mermaid" ? mermaid : markdown)}>Copiar</Btn>
            <Btn onClick={() => (dialog === "mermaid" ? download(`${slug(name)}.mmd`, mermaid) : download(`${slug(name)}.md`, markdown, "text/markdown"))}>
              <Download size={14} /> Baixar {dialog === "mermaid" ? ".mmd" : ".md"}
            </Btn>
            {dialog === "mermaid" && (
              <a className="rounded-lg border border-slate-700 px-3 py-1.5 text-[12px] text-slate-300 hover:bg-slate-800" href="https://mermaid.live" target="_blank" rel="noreferrer">
                Abrir mermaid.live
              </a>
            )}
          </div>
          <pre className="mono max-h-[60vh] overflow-auto rounded-lg bg-black/40 p-3 text-[11.5px] text-slate-300">{dialog === "mermaid" ? mermaid : markdown}</pre>
        </Modal>
      )}

      {dialog === "diff" && (
        <Modal title="Re-sincronização" wide onClose={() => setDialog(null)}>
          {!diffs.length ? (
            <div className="text-emerald-300">Nenhuma diferença: o diagrama está igual ao Dataverse ({env}).</div>
          ) : (
            <div className="space-y-4">
              <div className="text-slate-400">{diffs.length} tabela(s) mudaram desde a última carga. O diagrama já foi atualizado; salve para persistir.</div>
              {diffs.map((d) => (
                <div key={d.table} className="rounded-lg border border-slate-800 p-3">
                  <div className="mono mb-1 text-slate-100">{d.table}</div>
                  {d.added.length > 0 && <div className="text-[12px] text-emerald-300">+ {d.added.join(", ")}</div>}
                  {d.removed.length > 0 && <div className="text-[12px] text-rose-300">− {d.removed.join(", ")}</div>}
                  {d.changed.map((c) => (
                    <div key={c} className="text-[12px] text-amber-300">~ {c}</div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </Modal>
      )}
    </ActionsCtx.Provider>
  );
}

export default function App() {
  return (
    <ReactFlowProvider>
      <Inner />
    </ReactFlowProvider>
  );
}
