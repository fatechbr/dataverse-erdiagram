import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  SelectionMode,
  getNodesBounds,
  getViewportForBounds,
  useNodesState,
  useReactFlow,
  type Edge,
  type OnSelectionChangeParams,
} from "@xyflow/react";
import { toPng } from "html-to-image";
import {
  AlertTriangle,
  ChevronDown,
  CheckCircle2,
  Code2,
  Group,
  Info,
  Maximize2,
  Minimize2,
  Workflow,
  Boxes,
  FilePlus,
  SlidersHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Server,
  Moon,
  Sun,
  Settings,
  Library,
  SaveAll,
  XCircle,
  Download,
  FolderOpen,
  LayoutGrid,
  Loader2,
  RefreshCw,
  Save,
  Trash2,
  X,
  LogOut,
  Hand,
  SquareDashedMousePointer,
  MousePointerClick,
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
import { EnvManager } from "./components/EnvManager";
import { Btn, Check, Modal } from "./components/ui";
import { ActionsCtx, TableNode, type TableFlowNode } from "./components/TableNode";
import { SelfLoopEdge } from "./components/SelfLoopEdge";
import { BASE_TABLES, buildEdges, DEFAULT_SETTINGS, diffEntity, isPolymorphic, visibleColumns, type EntityDiff } from "./lib/diagram";
import { download, toMarkdown, toMermaid } from "./lib/export";
import { generateCrud, needsRefresh, type CodeLang, type CrudOp, type CodegenInput } from "./lib/codegen";
import { layoutGraph } from "./lib/layout";

const nodeTypes = { table: TableNode };
const edgeTypes = { selfLoop: SelfLoopEdge };
/** Distinct hues for N:1 lines (green is left out: it marks N:N). Mid-tones that read on dark and light backgrounds. */
const EDGE_PALETTE = ["#8b5cf6", "#3b82f6", "#ec4899", "#f97316", "#06b6d4", "#eab308", "#ef4444", "#a855f7", "#0ea5e9", "#d946ef", "#f59e0b", "#6366f1"];
const slug = (s: string) => s.trim().replace(/[^a-zA-Z0-9_\-. ]+/g, "_").replace(/\s+/g, "-") || "diagram";

function IconBtn({ children, onClick, disabled, title }: { children: React.ReactNode; onClick?: () => void; disabled?: boolean; title: string }) {
  return (
    <button
      title={title}
      aria-label={title}
      disabled={disabled}
      onClick={onClick}
      className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-transparent text-slate-300 transition hover:border-slate-700 hover:bg-slate-800 disabled:opacity-30 disabled:hover:border-transparent disabled:hover:bg-transparent"
    >
      {children}
    </button>
  );
}

function ExportMenu({ items, disabled }: { items: { label: string; hint: string; onClick: () => void }[]; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);
  return (
    <div ref={ref} className="relative shrink-0">
      <Btn onClick={() => setOpen((v) => !v)} disabled={disabled} title="Export the diagram">
        <Download size={14} /> Export <ChevronDown size={13} />
      </Btn>
      {open && (
        <div className="absolute right-0 top-full z-50 mt-1 w-56 overflow-hidden rounded-lg border border-slate-700 bg-slate-900 shadow-2xl shadow-black/60">
          {items.map((it) => (
            <button
              key={it.label}
              onClick={() => {
                setOpen(false);
                it.onClick();
              }}
              className="flex w-full flex-col px-3 py-2 text-left hover:bg-indigo-600/25"
            >
              <span className="text-slate-100">{it.label}</span>
              <span className="text-[10.5px] text-slate-500">{it.hint}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

interface RelatedItem {
  name: string;
  /** lookup columns that point to the table */
  via: string[];
}

function RelatedPicker({
  display,
  items,
  labelOf,
  cancelLabel,
  onCancel,
  onConfirm,
}: {
  display: string;
  items: RelatedItem[];
  labelOf: (name: string) => string;
  cancelLabel: string;
  onCancel: () => void;
  onConfirm: (names: string[], twoLevels: boolean) => void;
}) {
  const [picked, setPicked] = useState<Set<string>>(() => new Set(items.map((i) => i.name)));
  const [q, setQ] = useState("");
  const [twoLevels, setTwoLevels] = useState(false);
  const term = q.trim().toLowerCase();
  const shown = items.filter((i) => !term || `${i.name} ${labelOf(i.name)} ${i.via.join(" ")}`.toLowerCase().includes(term));
  const toggle = (n: string) =>
    setPicked((p) => {
      const x = new Set(p);
      x.has(n) ? x.delete(n) : x.add(n);
      return x;
    });
  return (
    <Modal title={`Add tables related to ${display}`} onClose={onCancel}>
      <div className="mb-3 flex items-center gap-2">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Filter…"
          autoFocus
          className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 outline-none focus:border-indigo-500"
        />
        <Btn onClick={() => setPicked((p) => new Set([...p, ...shown.map((i) => i.name)]))}>Select all</Btn>
        <Btn onClick={() => setPicked((p) => new Set([...p].filter((n) => !shown.some((i) => i.name === n))))}>None</Btn>
      </div>
      <div className="max-h-[45vh] space-y-0.5 overflow-auto rounded-lg border border-slate-800 p-1">
        {shown.map((i) => (
          <label key={i.name} className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 hover:bg-slate-800/70">
            <input type="checkbox" checked={picked.has(i.name)} onChange={() => toggle(i.name)} className="accent-indigo-500" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-slate-100">{labelOf(i.name)}</span>
              <span className="mono block truncate text-[11px] text-slate-500">
                {i.name} · via {i.via.join(", ")}
              </span>
            </span>
          </label>
        ))}
        {!shown.length && <div className="px-2 py-3 text-slate-500">Nothing found</div>}
      </div>
      <div className="mt-3">
        <Check checked={twoLevels} onChange={setTwoLevels} label="Also bring in the related tables of the selected ones (2 levels)" />
      </div>
      <div className="mt-4 flex items-center justify-between gap-2">
        <span className="text-slate-400">
          {picked.size} of {items.length} selected
        </span>
        <div className="flex gap-2">
          <Btn onClick={onCancel}>{cancelLabel}</Btn>
          <Btn primary disabled={!picked.size} onClick={() => onConfirm([...picked], twoLevels)}>
            Add {picked.size}
          </Btn>
        </div>
      </div>
    </Modal>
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

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2 border-b border-slate-800 px-4 py-3">
      <div className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-500">{title}</div>
      {children}
    </div>
  );
}

interface AppProps {
  /** "browser": signed in with Microsoft. "server": local server with config.json. */
  mode: "browser" | "server";
  user?: string;
  orgUrl?: string;
  onDisconnect: () => void;
}

function Inner({ mode, user, orgUrl, onDisconnect }: AppProps) {
  const browserMode = mode === "browser";
  const rf = useReactFlow();
  const [envs, setEnvs] = useState<EnvironmentInfo[]>([]);
  const [env, setEnv] = useState("");
  const [entities, setEntities] = useState<EntitySummary[]>([]);
  const [solutions, setSolutions] = useState<SolutionSummary[]>([]);
  const [solution, setSolution] = useState<SolutionSummary | undefined>();
  const [name, setName] = useState("New diagram");
  const [tables, setTables] = useState<string[]>([]);
  const [meta, setMeta] = useState<Record<string, EntityMeta>>({});
  const [settings, setSettings] = useState<DiagramSettings>(DEFAULT_SETTINGS);
  // ---- collapsible sidebar: pinned (open) or hidden, expanding on mouse hover ----
  const [pinned, setPinned] = useState(() => localStorage.getItem("sidebarPinned") !== "false");
  const [hover, setHover] = useState(false);
  const [typing, setTyping] = useState(false);
  const hoverTimer = useRef<number | undefined>(undefined);
  const expanded = pinned || hover || typing;
  useEffect(() => localStorage.setItem("sidebarPinned", String(pinned)), [pinned]);
  const isField = (t: EventTarget) => ["INPUT", "SELECT", "TEXTAREA"].includes((t as HTMLElement).tagName);
  const [notice, setNotice] = useState<{ title: string; message: string } | null>(null);
  const [confirmState, setConfirmState] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    danger: boolean;
    resolve: (v: boolean) => void;
  } | null>(null);
  /** Replaces window.confirm with an in-app modal. */
  const confirmAsk = (o: { title: string; message: string; confirmLabel?: string; danger?: boolean }) =>
    new Promise<boolean>((resolve) =>
      setConfirmState({ title: o.title, message: o.message, confirmLabel: o.confirmLabel ?? "Confirm", danger: !!o.danger, resolve }),
    );
  const answerConfirm = (v: boolean) => {
    confirmState?.resolve(v);
    setConfirmState(null);
  };
  const [ask, setAsk] = useState<{ display: string; items: RelatedItem[]; afterAdd?: boolean } | null>(null);
  const [ignoreBase, setIgnoreBase] = useState(true);
  const [colSearch, setColSearch] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  /** Relationship line whose details are shown on the right (exclusive with the selected table). */
  const [selectedEdge, setSelectedEdge] = useState<string | null>(null);
  useEffect(() => {
    if (selected) setSelectedEdge(null);
  }, [selected]);
  /** Canvas mode: dragging the background moves the canvas ("pan") or draws a selection box ("select"). */
  const [selectMode, setSelectMode] = useState(() => localStorage.getItem("dverd.selectMode") === "1");
  useEffect(() => localStorage.setItem("dverd.selectMode", selectMode ? "1" : "0"), [selectMode]);
  /** The multi-selection hint goes away once the user has selected several tables or closed it. */
  const [hintDone, setHintDone] = useState(() => localStorage.getItem("dverd.multiSelectHint") === "done");
  const finishHint = () => {
    localStorage.setItem("dverd.multiSelectHint", "done");
    setHintDone(true);
  };
  const [compact, setCompact] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  /** Long loads: shows a centered progress card. total 0 = still working out how many. */
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const onProgress = (done: number, total: number) => setProgress({ done, total });
  /** Loading the table and solution lists of an environment (null = still loading that list). */
  const [envLoad, setEnvLoad] = useState<{ env: string; tables: number | null; solutions: number | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<null | "open" | "mermaid" | "markdown" | "diff">(null);
  /** Table whose CRUD code is shown, plus the chosen language and operation. */
  const [codeFor, setCodeFor] = useState<string | null>(null);
  const [codeLang, setCodeLang] = useState<CodeLang>(() => (localStorage.getItem("dverd.codeLang") as CodeLang) || "csharp");
  const [codeOp, setCodeOp] = useState<CrudOp>("create");
  /** Right-click menu of a table card (screen position). */
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; table: string } | null>(null);
  useEffect(() => {
    if (!ctxMenu) return;
    const close = () => setCtxMenu(null);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("pointerdown", close);
    window.addEventListener("wheel", close, { passive: true });
    window.addEventListener("resize", close);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("wheel", close);
      window.removeEventListener("resize", close);
      window.removeEventListener("keydown", onKey);
    };
  }, [ctxMenu]);
  useEffect(() => localStorage.setItem("dverd.codeLang", codeLang), [codeLang]);
  const [saved, setSaved] = useState<SavedDiagramInfo[]>([]);
  const [diffs, setDiffs] = useState<EntityDiff[]>([]);
  const [incomingQ, setIncomingQ] = useState("");
  const [outgoingQ, setOutgoingQ] = useState("");
  const [nodes, setNodes, onNodesChange] = useNodesState<TableFlowNode>([]);
  const posRef = useRef<Record<string, { x: number; y: number }>>({});
  const createdAt = useRef(new Date().toISOString());
  const fileInput = useRef<HTMLInputElement>(null);
  const fileHandle = useRef<any>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [posVersion, setPosVersion] = useState(0);
  const [savedSig, setSavedSig] = useState<string | null>(null);
  const [epoch, setEpoch] = useState(0);
  const markClean = useRef(false);
  const sig = useMemo(
    () => JSON.stringify([name, tables, [...compact].sort(), settings, Object.keys(meta).length, posVersion]),
    [name, tables, compact, settings, meta, posVersion],
  );
  useEffect(() => {
    if (markClean.current) {
      markClean.current = false;
      setSavedSig(sig);
    }
  }, [sig, epoch]);
  const dirty = tables.length > 0 && sig !== savedSig;
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => dirty && e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const fail = (e: unknown) => setError(e instanceof Error ? e.message : String(e));

  // ---- environments ----
  const [theme, setTheme] = useState<"dark" | "light">(() => (localStorage.getItem("theme") === "light" ? "light" : "dark"));
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("light", theme === "light");
    root.classList.toggle("dark", theme === "dark");
    localStorage.setItem("theme", theme);
  }, [theme]);
  const [envEpoch, setEnvEpoch] = useState(0);
  const [envDialog, setEnvDialog] = useState(false);

  /** Reloads the environment list. `select` forces the selection (e.g. just created/renamed). */
  const reloadEnvs = async (select?: string) => {
    const list = await api.environments();
    setEnvs(list);
    setEnv((cur) => (select && list.some((x) => x.name === select) ? select : list.some((x) => x.name === cur) ? cur : (list[0]?.name ?? "")));
    setEnvEpoch((n) => n + 1); // credentials may have changed: reload tables/solutions
  };

  useEffect(() => {
    reloadEnvs().catch(fail);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!env) {
      setEntities([]);
      setSolutions([]);
      return;
    }
    setEntities([]);
    setSolutions([]);
    setSolution(undefined);
    let live = true; // ignores a slow answer from an environment the user already left
    setEnvLoad({ env, tables: null, solutions: null });
    const tablesReq = api.entities(env).then((e) => {
      if (!live) return;
      setEntities(e);
      setEnvLoad((l) => l && { ...l, tables: e.length });
    });
    const solutionsReq = api.solutions(env).then((s) => {
      if (!live) return;
      setSolutions(s);
      setEnvLoad((l) => l && { ...l, solutions: s.length });
    });
    Promise.all([tablesReq, solutionsReq])
      .catch((e) => live && fail(e))
      .finally(() => live && setEnvLoad(null));
    return () => {
      live = false;
    };
  }, [env, envEpoch]);

  const envInfo = envs.find((e) => e.name === env);
  const entityMap = useMemo(() => new Map(entities.map((e) => [e.logicalName, e])), [entities]);

  // ---- sync React Flow nodes with state ----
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
            dragHandle: ".drag-handle", // only the header moves the table; the columns stay clickable
            position: old?.position ?? posRef.current[t] ?? { x: 0, y: 0 },
            data: { meta: meta[t], settings, inDiagram, search: colSearch, compact: compact.has(t) },
            measured: old?.measured,
            selected: old?.selected,
          };
        }),
    );
  }, [tables, meta, settings, inDiagram, colSearch, compact, setNodes]);

  const diagramEdges = useMemo(() => buildEdges(tables, meta, settings), [tables, meta, settings]);
  /**
   * Picks the exit and entry sides from the relative position of the cards:
   * target on the right => leaves from the right and enters from the left; target on the left => the opposite;
   * same column => leaves and enters on the right (a "C" curve, no detour around the card).
   */
  const handlesFor = (e: { source: string; target: string; column?: string; kind: string }, xs: Map<string, number>) => {
    const dx = (xs.get(e.target) ?? 0) - (xs.get(e.source) ?? 0);
    const nn = e.kind === "N:N";
    if (dx >= 330) return { sourceHandle: nn ? "out" : e.column!, targetHandle: "in" };
    if (dx <= -330) return { sourceHandle: nn ? "out:L" : `${e.column}:L`, targetHandle: "in:R" };
    return { sourceHandle: nn ? "out" : e.column!, targetHandle: "in:R" };
  };

  const xs = useMemo(() => new Map(nodes.map((n) => [n.id, n.position.x])), [nodes]);
  /** Self-relationships (table -> same table) get their own loop index, so each loop is drawn at its own distance. */
  const loops = useMemo(() => {
    const byTable = new Map<string, string[]>();
    for (const e of diagramEdges) if (e.source === e.target) byTable.set(e.source, [...(byTable.get(e.source) ?? []), e.id]);
    const out = new Map<string, { loopIndex: number; loopCount: number }>();
    for (const ids of byTable.values()) ids.forEach((id, i) => out.set(id, { loopIndex: i, loopCount: ids.length }));
    return out;
  }, [diagramEdges]);

  /**
   * Line color. N:N stays green; each N:1 line gets its own hue, cycling through the palette per source table,
   * so the lookups leaving the same table are told apart (polymorphic ones stay dashed).
   */
  const edgeColors = useMemo(() => {
    const perTable = new Map<string, number>();
    const out = new Map<string, string>();
    for (const e of diagramEdges) {
      if (e.kind === "N:N") {
        out.set(e.id, "#34d399");
        continue;
      }
      const i = perTable.get(e.source) ?? 0;
      perTable.set(e.source, i + 1);
      out.set(e.id, EDGE_PALETTE[i % EDGE_PALETTE.length]);
    }
    return out;
  }, [diagramEdges]);

  const edges: Edge[] = useMemo(
    () =>
      diagramEdges.map((e) => {
        const loop = loops.get(e.id);
        const dim = selectedEdge ? e.id !== selectedEdge : selected && e.source !== selected && e.target !== selected;
        const color = edgeColors.get(e.id) ?? "#8b5cf6";
        return {
          id: e.id,
          source: e.source,
          target: e.target,
          ...handlesFor(e, xs),
          type: loop ? "selfLoop" : "default",
          data: loop,
          label: e.kind === "N:N" ? e.label : `N:1 · ${e.label}`,
          labelBgPadding: [6, 3] as [number, number],
          labelBgBorderRadius: 6,
          animated: !dim && (!!selected || !!selectedEdge),
          style: { stroke: color, strokeWidth: dim ? 1 : e.id === selectedEdge ? 3 : 1.8, opacity: dim ? 0.18 : 1, strokeDasharray: e.polymorphic || e.kind === "N:N" ? "6 4" : undefined },
          markerEnd: { type: MarkerType.ArrowClosed, color },
          markerStart: e.kind === "N:N" ? { type: MarkerType.ArrowClosed, color } : undefined,
        };
      }),
    [diagramEdges, selected, selectedEdge, xs, loops, edgeColors],
  );

  // ---- multi-selection ----
  const selectedIds = useMemo(() => nodes.filter((n) => n.selected).map((n) => n.id), [nodes]);

  /** Every table reachable from `start` through the relationship lines (direction ignored). */
  const groupOf = (start: string): Set<string> => {
    const adj = new Map<string, string[]>();
    for (const e of diagramEdges) {
      adj.set(e.source, [...(adj.get(e.source) ?? []), e.target]);
      adj.set(e.target, [...(adj.get(e.target) ?? []), e.source]);
    }
    const seen = new Set([start]);
    const stack = [start];
    while (stack.length) for (const n of adj.get(stack.pop()!) ?? []) if (!seen.has(n)) (seen.add(n), stack.push(n));
    return seen;
  };

  const selectOnly = (ids: Set<string>) => {
    setSelected(null);
    setNodes((ns) => ns.map((n) => ({ ...n, selected: ids.has(n.id) })));
  };

  /** Selects one table the same way a click on it does: selection border on the card plus its details panel. */
  const selectTable = (t: string) => {
    setNodes((ns) => ns.map((n) => (n.selected === (n.id === t) ? n : { ...n, selected: n.id === t })));
    setSelected(t);
  };

  const selectGroup = (t: string) => {
    const ids = groupOf(t);
    selectOnly(ids);
    if (ids.size > 1) finishHint();
    else setError(`${t} has no relationship lines to other tables in the diagram.`);
  };

  // Hand mode: the left button moves the canvas, so a right-drag on the background draws the selection box.
  // (Select mode is the mirror: left-drag selects, right-drag moves; that one is built into React Flow.)
  const mainRef = useRef<HTMLElement>(null);
  const [box, setBox] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const onCanvasPointerDown = (e: React.PointerEvent) => {
    if (selectMode || e.button !== 2) return;
    const target = e.target as HTMLElement;
    if (!target.closest(".react-flow__pane") || target.closest(".react-flow__node")) return;
    const start = { x: e.clientX, y: e.clientY };
    const additive = e.shiftKey || e.ctrlKey || e.metaKey;
    let cur = start;
    const move = (ev: PointerEvent) => {
      cur = { x: ev.clientX, y: ev.clientY };
      setBox({ x0: start.x, y0: start.y, x1: cur.x, y1: cur.y });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setBox(null);
      if (Math.abs(cur.x - start.x) < 4 && Math.abs(cur.y - start.y) < 4) return; // a click, not a drag
      const a = rf.screenToFlowPosition({ x: Math.min(start.x, cur.x), y: Math.min(start.y, cur.y) });
      const b = rf.screenToFlowPosition({ x: Math.max(start.x, cur.x), y: Math.max(start.y, cur.y) });
      const ids = new Set<string>();
      for (const n of rf.getNodes()) {
        const w = n.measured?.width ?? 330;
        const h = n.measured?.height ?? 80;
        const hit = n.position.x < b.x && n.position.x + w > a.x && n.position.y < b.y && n.position.y + h > a.y;
        if (hit || (additive && n.selected)) ids.add(n.id);
      }
      selectOnly(ids);
      if (ids.size > 1) finishHint();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  /** No browser menu on the canvas background: the right button pans or selects there. */
  const onCanvasContextMenu = (e: React.MouseEvent) => {
    const target = e.target as HTMLElement;
    if (target.closest(".react-flow__pane") && !target.closest(".react-flow__node")) e.preventDefault();
  };

  // Esc clears the multi-selection (not while typing in a field).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || (e.target as HTMLElement)?.closest?.("input, textarea, select")) return;
      setNodes((ns) => (ns.some((n) => n.selected) ? ns.map((n) => ({ ...n, selected: false })) : ns));
      setSelectedEdge(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setNodes]);

  const onSelectionChange = useCallback(({ nodes: sel }: OnSelectionChangeParams) => {
    if (sel.length > 1) {
      setSelected(null); // several tables: the details panel of a single table does not apply
      if (localStorage.getItem("dverd.multiSelectHint") !== "done") {
        localStorage.setItem("dverd.multiSelectHint", "done");
        setHintDone(true);
      }
    }
  }, []);

  /** Lays out only the selected tables, keeping the group where it is. */
  const arrangeSelection = () => {
    const sel = nodes.filter((n) => n.selected);
    if (sel.length < 2) return;
    const pos = layoutGraph(
      sel.map((n) => ({ id: n.id, width: 330, height: n.measured?.height ?? estimate(n.data.meta) })),
      diagramEdges,
    );
    const minX = Math.min(...sel.map((n) => n.position.x));
    const minY = Math.min(...sel.map((n) => n.position.y));
    const pMinX = Math.min(...sel.map((n) => pos[n.id].x));
    const pMinY = Math.min(...sel.map((n) => pos[n.id].y));
    setNodes((ns) => ns.map((n) => (n.selected ? { ...n, position: { x: pos[n.id].x - pMinX + minX, y: pos[n.id].y - pMinY + minY } } : n)));
    setPosVersion((v) => v + 1);
  };

  const removeSelection = async () => {
    const ids = new Set(selectedIds);
    if (!(await confirmAsk({ title: "Remove tables", message: `Remove the ${ids.size} selected tables from the diagram? Dataverse is not changed.`, confirmLabel: "Remove", danger: true }))) return;
    setTables((ts) => ts.filter((t) => !ids.has(t)));
  };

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

  // ---- add tables ----
  const addTables = async (names: string[], withDepth = 0, label = "Loading tables…") => {
    if (!env) return;
    setBusy(label);
    setError(null);
    if (names.length > 3) setProgress({ done: 0, total: names.length });
    try {
      const visited = new Set(tables);
      const toAdd: string[] = [];
      const local: Record<string, EntityMeta> = { ...meta };
      let frontier = names.filter((n) => !visited.has(n));
      frontier.forEach((n) => visited.add(n));
      for (let level = 0; frontier.length; level++) {
        const need = frontier.filter((n) => !local[n]);
        if (need.length) {
          if (level > 0) setBusy(`Loading ${need.length} related tables…`);
          const r = await api.batch(env, need, false, need.length > 3 ? onProgress : undefined);
          r.entities.forEach((e) => (local[e.logicalName] = e));
          if (r.errors.length) setError(`Failed to load: ${r.errors.map((e) => e.name).join(", ")}`);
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
        if (toAdd.length + frontier.length > 120 && !(await confirmAsk({ title: "Many tables", message: `This will add more than ${toAdd.length + frontier.length} tables to the diagram. Continue?`, confirmLabel: "Continue" }))) break;
      }
      if (!toAdd.length) return;
      if (toAdd.length > 3) {
        setBusy(`Arranging ${toAdd.length} tables…`);
        await new Promise((r) => setTimeout(r, 30)); // let the message paint before the layout runs
      }
      // position only the new ones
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
      return local;
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
      setProgress(null);
    }
  };

  /** Tables pointed to by m's visible lookups that are not in the diagram yet. */
  const relatedItems = (m: EntityMeta): RelatedItem[] => {
    const via = new Map<string, string[]>();
    for (const c of visibleColumns(m, settings))
      for (const t of c.targets ?? []) {
        if (t === m.logicalName || inDiagram.has(t) || (ignoreBase && BASE_TABLES.has(t))) continue;
        via.set(t, [...(via.get(t) ?? []), c.logicalName]);
      }
    return [...via].map(([name, v]) => ({ name, via: v }));
  };

  /** Adds only the table and asks whether to bring in the related tables (lookups). */
  const pickTable = async (name: string) => {
    const local = await addTables([name], 0, `Adding ${name}…`);
    const m = local?.[name];
    if (!m) return;
    const items = relatedItems(m);
    if (items.length) setAsk({ display: m.displayName, items, afterAdd: true });
  };

  const loadSolution = async (s: SolutionSummary) => {
    setBusy(`Reading solution ${s.friendlyName}…`);
    setProgress({ done: 0, total: 0 });
    try {
      const names = await api.solutionEntities(env, s.id);
      if (!names.length) {
        setBusy(null);
        setProgress(null);
        return setError("The solution has no tables.");
      }
      await addTables(names, 0, `Loading ${names.length} tables from ${s.friendlyName}…`);
      setSolution(s); // only now: the tables are in the diagram
      if (name === "New diagram") setName(s.friendlyName);
    } catch (e) {
      fail(e);
      setBusy(null);
      setProgress(null);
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
        const items = relatedItems(m);
        if (!items.length) return setError(`No new tables to expand from ${t}.`);
        setAsk({ display: m.displayName, items });
      },
      remove: removeTable,
      selectGroup,
      code: (t: string) => setCodeFor(t),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [meta, settings, inDiagram, ignoreBase, tables, env, nodes, diagramEdges],
  );

  // ---- save / open / export ----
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

  const saveTypes = [{ description: "Dataverse diagram", accept: { "application/json": [".dverd"] } }];
  const openTypes = [{ description: "Dataverse diagram", accept: { "application/json": [".dverd"] } }];

  /** Saves wherever the user chooses (Chrome/Edge). Without the API, downloads the file. */
  /** Asks before discarding unsaved changes. */
  const canDiscard = async () =>
    !dirty ||
    (await confirmAsk({
      title: "Unsaved changes",
      message: "This diagram has changes that have not been saved yet. If you continue, they will be lost.",
      confirmLabel: "Discard changes",
      danger: true,
    }));

  /** Closes the current file and starts a new, empty diagram. */
  const closeProject = async () => {
    if (!(await canDiscard())) return;
    posRef.current = {};
    createdAt.current = new Date().toISOString();
    fileHandle.current = null;
    markClean.current = true;
    setFileName(null);
    setTables([]);
    setNodes([]);
    setCompact(new Set());
    setSelected(null);
    setSolution(undefined);
    setName("New diagram");
    setError(null);
    setDialog(null);
    setEpoch((n) => n + 1);
  };

  const save = async (saveAs = false) => {
    const w = window as any;
    const json = JSON.stringify(buildFile(), null, 2);
    if (!w.showSaveFilePicker) {
      download(`${slug(name)}.dverd`, json, "application/json");
      return;
    }
    try {
      let h = fileHandle.current;
      if (!h || saveAs) {
        h = await w.showSaveFilePicker({ suggestedName: `${slug(name)}.dverd`, types: saveTypes });
        fileHandle.current = h;
        setFileName(h.name);
      }
      const stream = await h.createWritable();
      await stream.write(json);
      await stream.close();
      setError(null);
      setSavedSig(sig);
      setBusy(`Saved: ${h.name}`);
      setTimeout(() => setBusy(null), 1600);
    } catch (e) {
      if ((e as Error).name !== "AbortError") fail(e);
    }
  };

  /** Opens a diagram from any folder on the machine and remembers the file for the next "Save". */
  const openFromDisk = async () => {
    const w = window as any;
    if (!(await canDiscard())) return;
    if (!w.showOpenFilePicker) return openDialog();
    try {
      const [h] = await w.showOpenFilePicker({ types: openTypes, multiple: false });
      const text = await (await h.getFile()).text();
      loadFile(JSON.parse(text));
      fileHandle.current = h;
      setFileName(h.name);
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
      setError(e instanceof SyntaxError ? "Invalid JSON." : String(e));
    }
  };

  const loadFile = (d: DiagramFile) => {
    if (d.format !== "dataverse-erdiagram") return setError("This file is not a valid diagram.");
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
    fileHandle.current = null;
    markClean.current = true;
    setEpoch((n) => n + 1);
    setFileName(null);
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
    setBusy("Re-syncing with Dataverse…");
    if (tables.length > 3) setProgress({ done: 0, total: tables.length });
    try {
      const r = await api.batch(env, tables, true, tables.length > 3 ? onProgress : undefined);
      const found: EntityDiff[] = [];
      for (const n of r.entities) {
        const d = diffEntity(meta[n.logicalName], n);
        if (d) found.push(d);
      }
      setMeta((m) => ({ ...m, ...Object.fromEntries(r.entities.map((e) => [e.logicalName, e])) }));
      const gone = r.errors.map((e) => `${e.name}: ${e.error.slice(0, 100)}`);
      setDiffs(found);
      if (gone.length) setError("Tables not found / error: " + gone.join("; "));
      if (found.length) setDialog("diff");
      else if (!gone.length) setNotice({ title: "All up to date", message: `The diagram matches Dataverse (${env}).` });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
      setProgress(null);
    }
  };

  const exportPng = async () => {
    const list = rf.getNodes();
    if (!list.length) return;
    const b = getNodesBounds(list);
    const w = Math.min(Math.ceil(b.width) + 160, 9000);
    const h = Math.min(Math.ceil(b.height) + 160, 9000);
    const vp = getViewportForBounds(b, w, h, 0.1, 2, 0.05);
    setBusy("Generating image…");
    try {
      const url = await toPng(document.querySelector(".react-flow__viewport") as HTMLElement, {
        backgroundColor: theme === "dark" ? "#070b14" : "#f1f5f9",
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

  // ---- autocomplete items ----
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
  /** Tables the selected table points to through its own lookups (one entry per lookup column and target). */
  const outgoingAll = useMemo(() => {
    if (!sel) return [];
    return sel.columns
      .filter((c) => c.targets?.length && !/^(createdby|modifiedby|createdonbehalfby|modifiedonbehalfby|ownerid|owninguser|owningteam|owningbusinessunit)$/.test(c.logicalName))
      .flatMap((c) => c.targets!.map((target) => ({ column: c, target })))
      .sort((a, b) => Number(inDiagram.has(a.target)) - Number(inDiagram.has(b.target)) || a.target.localeCompare(b.target));
  }, [sel, inDiagram]);
  const outgoing = useMemo(() => {
    const q = outgoingQ.toLowerCase();
    return outgoingAll.filter((o) => !q || `${o.target} ${o.column.logicalName} ${o.column.displayName}`.toLowerCase().includes(q)).slice(0, 80);
  }, [outgoingAll, outgoingQ]);

  /** Details of the selected relationship line: both tables, the lookup column and the Dataverse relationship. */
  const edgeInfo = useMemo(() => {
    const e = selectedEdge ? diagramEdges.find((x) => x.id === selectedEdge) : undefined;
    if (!e) return undefined;
    const src = meta[e.source];
    const tgt = meta[e.target];
    const column = e.column ? src?.columns.find((c) => c.logicalName === e.column) : undefined;
    const rel =
      e.kind === "N:N"
        ? src?.relationships.find((r) => `nn:${r.schemaName}` === e.id)
        : [...(src?.relationships ?? []), ...(tgt?.relationships ?? [])].find(
            (r) => r.kind !== "N:N" && r.referencingEntity === e.source && r.referencedEntity === e.target && r.referencingAttribute === e.column,
          );
    return { e, src, tgt, column, rel };
  }, [selectedEdge, diagramEdges, meta]);

  /** Input of the CRUD code generator: the table, the columns shown on its card, and how to find entity set names. */
  const codeInput = useMemo((): CodegenInput | undefined => {
    const m = codeFor ? meta[codeFor] : undefined;
    if (!m) return undefined;
    return {
      meta: m,
      columns: visibleColumns(m, settings),
      entitySetOf: (t) => meta[t]?.entitySetName ?? entityMap.get(t)?.entitySetName,
      orgUrl: orgUrl ?? envInfo?.url,
    };
  }, [codeFor, meta, settings, entityMap, orgUrl, envInfo]);
  const code = useMemo(() => (codeInput ? generateCrud(codeLang, codeOp, codeInput) : ""), [codeInput, codeLang, codeOp]);

  const set = <K extends keyof DiagramSettings>(k: K, v: DiagramSettings[K]) => setSettings((s) => ({ ...s, [k]: v }));

  return (
    <ActionsCtx.Provider value={actions}>
      <div className="flex h-full">
        {/* Sidebar */}
        <div
          className={`relative shrink-0 transition-[width] duration-200 ${pinned ? "w-[340px]" : "w-16"}`}
          onMouseEnter={() => {
            window.clearTimeout(hoverTimer.current);
            setHover(true);
          }}
          onMouseLeave={() => {
            window.clearTimeout(hoverTimer.current);
            hoverTimer.current = window.setTimeout(() => setHover(false), 250);
          }}
          onFocusCapture={(e) => isField(e.target) && setTyping(true)}
          onBlurCapture={(e) => isField(e.target) && setTyping(false)}
        >
        <aside
          className={`flex h-full flex-col overflow-hidden border-r border-slate-800 bg-surface transition-[width] duration-200 ${
            pinned ? "w-[340px]" : `absolute left-0 top-0 z-40 ${expanded ? "w-[340px] shadow-2xl shadow-black/50" : "w-16"}`
          }`}
        >
          {!expanded && (
            <div className="flex flex-col items-center gap-3 py-3 text-slate-400">
              <img src="/icon.png" alt="" className="h-[53px] w-[53px] rounded-xl" />
              <button title="Pin menu open" aria-label="Pin menu open" onClick={() => setPinned(true)} className="grid h-8 w-8 place-items-center rounded-lg hover:bg-slate-800">
                <PanelLeftOpen size={16} />
              </button>
              <div className="my-1 h-px w-6 bg-slate-800" />
              <Server size={16} />
              <Search size={16} />
              <Boxes size={16} />
              <SlidersHorizontal size={16} />
            </div>
          )}
          <div className={expanded ? "flex min-h-0 w-[340px] flex-1 flex-col" : "hidden"}>
          <div className="border-b border-slate-800 px-4 py-3">
            <div className="flex items-center gap-2">
              <img src="/icon.png" alt="" className="h-[53px] w-[53px] rounded-xl" />
              <div>
                <div className="text-[13px] font-semibold text-strong">Dataverse ER Diagram</div>
                <div className="text-[10.5px] text-slate-500">Visual table modeling</div>
              </div>
              <button
                title={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
                aria-label="Alternar tema"
                onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
                className="ml-auto grid h-8 w-8 place-items-center rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800"
              >
                {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
              </button>
              <button
                title={pinned ? "Hide menu (opens on hover)" : "Pin menu open"}
                aria-label={pinned ? "Hide menu" : "Pin menu"}
                onClick={() => setPinned((p) => !p)}
                className="grid h-8 w-8 place-items-center rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800"
              >
                {pinned ? <PanelLeftClose size={15} /> : <PanelLeftOpen size={15} />}
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto">
            {browserMode ? (
              <Section title="Environment">
                <div className="rounded-lg border border-indigo-500/40 bg-indigo-600/10 px-3 py-2">
                  <div className="truncate text-[12.5px] font-medium text-strong" title={orgUrl}>{env || orgUrl}</div>
                  <div className="truncate text-[11px] text-slate-400" title={user}>{user}</div>
                </div>
                <button onClick={onDisconnect} className="flex items-center gap-1.5 text-[12px] text-indigo-300 hover:text-indigo-200">
                  <LogOut size={13} /> Disconnect
                </button>
              </Section>
            ) : (
              <Section title="Environment">
              <div className="flex flex-wrap gap-1.5">
                {envs.map((e) => (
                  <button
                    key={e.name}
                    onClick={() => setEnv(e.name)}
                    className={`min-w-[64px] flex-1 truncate rounded-lg border px-2 py-1.5 text-[12px] uppercase ${
                      env === e.name ? (e.isProduction ? "border-rose-500 bg-rose-600/20 text-rose-200" : "border-indigo-500 bg-indigo-600/25 text-strong") : "border-slate-700 text-slate-400 hover:bg-slate-800"
                    }`}
                  >
                    {e.name}
                  </button>
                ))}
              </div>
              {envInfo?.isProduction && <div className="text-[11px] text-rose-300">Production (metadata is read-only).</div>}
              {!envs.length && <div className="text-slate-400">No environments configured.</div>}
              <button onClick={() => setEnvDialog(true)} className="flex items-center gap-1.5 text-[12px] text-indigo-300 hover:text-indigo-200">
                <Settings size={13} /> {envs.length ? "Manage environments" : "Add environment"}
              </button>
            </Section>
            )}

            <Section title="Add table (autocomplete)">
              <Autocomplete
                items={entityItems}
                disabled={!entities.length}
                placeholder={entities.length ? `Search ${entities.length} tables…` : "Loading…"}
                onPick={(it) => pickTable(it.key)}
                keepOpen
              />
              <Check checked={ignoreBase} onChange={setIgnoreBase} label="Ignore base tables (systemuser, team, businessunit…)" />
            </Section>

            <Section title="Load solution">
              <Autocomplete items={solutionItems} disabled={!solutions.length} placeholder="Search solutions…" onPick={(it) => loadSolution(solutions.find((s) => s.id === it.key)!)} />
              {solution && <div className="text-[11px] text-slate-400">Loaded: <span className="text-slate-200">{solution.friendlyName}</span></div>}
            </Section>

            <Section title="Visible columns">
              <Segmented<ColumnFilter>
                value={settings.columnFilter}
                onChange={(v) => set("columnFilter", v)}
                options={[
                  ["all", "All"],
                  ["custom", "Custom"],
                  ["system", "System"],
                ]}
              />
              <Check checked={settings.hideAudit} onChange={(v) => set("hideAudit", v)} label="Hide audit columns (createdon, owner, modifiedby…)" />
              <Check checked={settings.onlyKeyColumns} onChange={(v) => set("onlyKeyColumns", v)} label="Keys, lookups and choices only" />
              <Check checked={settings.showOptions} onChange={(v) => set("showOptions", v)} label="Expand choice options" />
              <input
                value={colSearch}
                onChange={(e) => setColSearch(e.target.value)}
                placeholder="Highlight column…"
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 outline-none placeholder:text-slate-500 focus:border-indigo-500"
              />
            </Section>

            <Section title={`In the diagram (${tables.length})`}>
              <div className="max-h-56 space-y-0.5 overflow-auto">
                {tables.map((t) => (
                  <div key={t} className={`group flex items-center justify-between rounded px-2 py-1 ${selected === t ? "bg-indigo-600/25" : "hover:bg-slate-800/60"}`}>
                    <button
                      className="mono min-w-0 truncate text-left text-[11.5px] text-slate-300"
                      onClick={() => {
                        selectTable(t);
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
                {!tables.length && <div className="text-slate-500">Add tables or load a solution.</div>}
              </div>
              {tables.length > 0 && (
                <button className="text-[11px] text-slate-500 hover:text-rose-400" onClick={async () => (await confirmAsk({ title: "Clear diagram", message: "Remove all tables from the diagram?", confirmLabel: "Clear", danger: true })) && (setTables([]), setNodes([]), setSelected(null))}>
                  Clear diagram
                </button>
              )}
            </Section>
          </div>
          </div>
        </aside>
        </div>

        {/* Canvas */}
        <main ref={mainRef} className="relative min-w-0 flex-1" onPointerDownCapture={onCanvasPointerDown} onContextMenu={onCanvasContextMenu}>
          <div className="absolute left-3 right-3 top-3 z-10 flex items-center gap-1.5 rounded-xl border border-slate-800 bg-surface/90 px-2 py-1.5 backdrop-blur">
            <div className="w-64 min-w-[140px] shrink">
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                title={name}
                className="w-full truncate rounded-md bg-transparent px-2 py-0.5 text-[14px] font-semibold text-strong outline-none hover:bg-slate-800 focus:bg-slate-800"
              />
              <div className="flex items-center gap-1 px-2 text-[10.5px] leading-4 text-slate-500">
                {dirty && <span title="Unsaved changes" className="text-amber-400">●</span>}
                <span className="mono truncate" title={fileName ?? "Not saved to a file yet"}>
                  {fileName ?? "not saved to a file"}
                </span>
              </div>
            </div>
            <div className="mx-1 h-6 w-px shrink-0 bg-slate-800" />
            <IconBtn title="New diagram (closes the current one)" onClick={closeProject}>
              <FilePlus size={16} />
            </IconBtn>
            <IconBtn title="Open a .dverd file from any folder" onClick={openFromDisk}>
              <FolderOpen size={16} />
            </IconBtn>
            {!browserMode && (
              <IconBtn title="Diagrams saved in the project's diagrams/ folder" onClick={openDialog}>
                <Library size={16} />
              </IconBtn>
            )}
            <Btn primary onClick={() => save(false)} disabled={!tables.length} title={fileName ? `Save to ${fileName}` : "Choose where to save"}>
              <Save size={14} /> Save
            </Btn>
            <IconBtn title="Save as… (another location or name)" onClick={() => save(true)} disabled={!tables.length}>
              <SaveAll size={16} />
            </IconBtn>
            <IconBtn title="Close the current file" onClick={closeProject} disabled={!tables.length && !fileName}>
              <XCircle size={16} />
            </IconBtn>
            <div className="mx-1 h-6 w-px shrink-0 bg-slate-800" />
            <IconBtn title="Re-sync: reloads metadata and shows what changed" onClick={resync} disabled={!tables.length}>
              <RefreshCw size={16} />
            </IconBtn>
            <IconBtn title="Auto-arrange" onClick={autoLayout} disabled={!tables.length}>
              <LayoutGrid size={16} />
            </IconBtn>
            <div className="mx-1 h-6 w-px shrink-0 bg-slate-800" />
            <div className="flex shrink-0 items-center rounded-lg border border-slate-700 p-0.5" role="group" aria-label="Canvas mode">
              <button
                title="Hand: left-drag on the background moves the canvas; right-drag selects an area"
                aria-pressed={!selectMode}
                onClick={() => setSelectMode(false)}
                className={`grid h-7 w-8 place-items-center rounded-md ${!selectMode ? "bg-indigo-600/30 text-strong" : "text-slate-400 hover:bg-slate-800"}`}
              >
                <Hand size={15} />
              </button>
              <button
                title="Select: left-drag on the background selects an area; right-drag moves the canvas"
                aria-pressed={selectMode}
                onClick={() => setSelectMode(true)}
                className={`grid h-7 w-8 place-items-center rounded-md ${selectMode ? "bg-indigo-600/30 text-strong" : "text-slate-400 hover:bg-slate-800"}`}
              >
                <SquareDashedMousePointer size={15} />
              </button>
            </div>
            <div className="flex-1" />
            <ExportMenu
              disabled={!tables.length}
              items={[
                { label: "Markdown", hint: "Readable document with embedded Mermaid", onClick: () => setDialog("markdown") },
                { label: "Mermaid", hint: "erDiagram code (.mmd)", onClick: () => setDialog("mermaid") },
                { label: "PNG", hint: "Diagram image", onClick: exportPng },
                { label: "JSON", hint: "Full structure (.json)", onClick: () => download(`${slug(name)}.json`, JSON.stringify(buildFile(), null, 2), "application/json") },
              ]}
            />
          </div>

          {box && mainRef.current && (() => {
            const r = mainRef.current.getBoundingClientRect();
            return (
              <div
                className="pointer-events-none absolute z-20 rounded-sm border border-indigo-400 bg-indigo-500/10"
                style={{
                  left: Math.min(box.x0, box.x1) - r.left,
                  top: Math.min(box.y0, box.y1) - r.top,
                  width: Math.abs(box.x1 - box.x0),
                  height: Math.abs(box.y1 - box.y0),
                }}
              />
            );
          })()}

          {selectedIds.length > 1 && (
            <div className="absolute left-1/2 top-[72px] z-20 flex -translate-x-1/2 items-center gap-3 rounded-xl border border-indigo-500/50 bg-slate-900/95 px-3 py-1.5 shadow-xl">
              <span className="whitespace-nowrap text-[12.5px] text-slate-200">
                <b className="text-strong">{selectedIds.length} tables selected</b>
                <span className="text-slate-400"> · drag any of them to move the group</span>
              </span>
              <div className="h-5 w-px bg-slate-700" />
              <button onClick={arrangeSelection} title="Arrange only the selected tables, in place" className="flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-[12px] text-slate-300 hover:bg-slate-800">
                <LayoutGrid size={13} /> Arrange
              </button>
              <button onClick={removeSelection} title="Remove the selected tables from the diagram" className="flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-[12px] text-slate-300 hover:bg-slate-800 hover:text-rose-300">
                <Trash2 size={13} /> Remove
              </button>
              <button onClick={() => selectOnly(new Set())} title="Clear the selection (Esc or click the background)" className="grid h-6 w-6 place-items-center rounded-md text-slate-400 hover:bg-slate-800 hover:text-strong">
                <X size={14} />
              </button>
            </div>
          )}

          {!hintDone && tables.length > 1 && selectedIds.length < 2 && (
            <div className="absolute bottom-4 left-14 z-10 flex max-w-[calc(100%-260px)] items-start gap-2 rounded-xl border border-slate-700 bg-slate-900/90 px-3 py-2 text-[11.5px] text-slate-300 shadow-lg">
              <MousePointerClick size={15} className="mt-0.5 shrink-0 text-indigo-300" />
              <div>
                <div className="font-medium text-slate-200">Move several tables at once</div>
                <div className="text-slate-400">
                  Double-click a table header to select its whole group · {selectMode ? "left" : "right"}-drag on the background (or{" "}
                  <kbd className="mono text-slate-300">Shift</kbd> + drag) to select an area · <kbd className="mono text-slate-300">Ctrl</kbd> + click to add a table. Then
                  drag any selected table.
                </div>
              </div>
              <button onClick={finishHint} title="Hide this tip" className="text-slate-500 hover:text-strong">
                <X size={13} />
              </button>
            </div>
          )}

          {busy && progress && (
            <div className="absolute inset-0 z-30 grid place-items-center bg-canvas/50 backdrop-blur-[1px]" role="status" aria-live="polite">
              <div className="w-[360px] max-w-[90%] rounded-2xl border border-slate-700 bg-slate-900/95 p-5 shadow-2xl">
                <div className="flex items-center gap-2.5 text-[13px] text-slate-200">
                  <Loader2 size={17} className="shrink-0 animate-spin text-indigo-400" />
                  <span className="truncate">{busy}</span>
                </div>
                <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-slate-800">
                  {progress.total > 0 ? (
                    <div className="h-full rounded-full bg-indigo-500 transition-[width] duration-200" style={{ width: `${Math.round((progress.done / progress.total) * 100)}%` }} />
                  ) : (
                    <div className="h-full w-1/3 animate-pulse rounded-full bg-indigo-500" />
                  )}
                </div>
                <div className="mt-2 text-right text-[11px] text-slate-400">
                  {progress.total > 0 ? `${progress.done} of ${progress.total} tables` : "Finding the tables…"}
                </div>
              </div>
            </div>
          )}

          {envLoad && !(busy && progress) && (() => {
            const steps = [
              { label: "Tables", count: envLoad.tables },
              { label: "Solutions", count: envLoad.solutions },
            ];
            const done = steps.filter((s) => s.count !== null).length;
            return (
              <div className="absolute inset-0 z-30 grid place-items-center bg-canvas/50 backdrop-blur-[1px]" role="status" aria-live="polite">
                <div className="w-[360px] max-w-[90%] rounded-2xl border border-slate-700 bg-slate-900/95 p-5 shadow-2xl">
                  <div className="flex items-center gap-2.5 text-[13px] text-slate-200">
                    <Loader2 size={17} className="shrink-0 animate-spin text-indigo-400" />
                    <span className="truncate">Loading {envLoad.env}…</span>
                  </div>
                  <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-slate-800">
                    {done ? (
                      <div className="h-full rounded-full bg-indigo-500 transition-[width] duration-300" style={{ width: `${(done / steps.length) * 100}%` }} />
                    ) : (
                      <div className="h-full w-1/3 animate-pulse rounded-full bg-indigo-500" />
                    )}
                  </div>
                  <div className="mt-3 space-y-1.5 text-[12px]">
                    {steps.map((s) => (
                      <div key={s.label} className="flex items-center justify-between">
                        <span className="flex items-center gap-2 text-slate-300">
                          {s.count === null ? <Loader2 size={13} className="animate-spin text-slate-500" /> : <CheckCircle2 size={13} className="text-emerald-400" />}
                          {s.label}
                        </span>
                        <span className="text-slate-400">{s.count === null ? "loading…" : `${s.count} found`}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            );
          })()}

          {((busy && !progress) || error) && (
            <div className="absolute bottom-4 left-1/2 z-20 flex max-w-[70%] -translate-x-1/2 items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/95 px-4 py-2 shadow-xl">
              {busy ? <Loader2 size={15} className="animate-spin text-indigo-400" /> : <AlertTriangle size={15} className="text-amber-400" />}
              <span className={busy ? "text-slate-200" : "text-amber-200"}>{busy ?? error}</span>
              {!busy && (
                <button onClick={() => setError(null)} className="text-slate-500 hover:text-strong">
                  <X size={14} />
                </button>
              )}
            </div>
          )}

          {!tables.length && (
            <div className="pointer-events-none absolute inset-0 z-0 grid place-items-center text-center text-slate-500">
              <div>
                <LayoutGrid size={40} className="mx-auto mb-3 text-slate-700" />
                <div className="text-[15px] text-slate-300">Start by searching for a table or loading a solution</div>
                <div className="mt-1">Lookups, choices (global/local) and polymorphic lookups show up automatically.</div>
              </div>
            </div>
          )}

          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            onNodesChange={(c) => {
              if (c.some((x) => x.type === "position" && x.dragging === false)) setPosVersion((v) => v + 1);
              onNodesChange(c);
            }}
            onNodeClick={(e, n) => {
              if (e.ctrlKey || e.metaKey || e.shiftKey) return; // adding to a multi-selection
              setSelected(n.id);
            }}
            onEdgeClick={(_, e) => {
              setSelected(null);
              setSelectedEdge(e.id);
            }}
            onPaneClick={() => (setSelected(null), setSelectedEdge(null))}
            onNodeContextMenu={(e, n) => {
              e.preventDefault();
              setCtxMenu({ x: e.clientX, y: e.clientY, table: n.id });
            }}
            onSelectionChange={onSelectionChange}
            selectionOnDrag={selectMode}
            panOnDrag={selectMode ? [1, 2] : [0, 1]}
            selectionMode={SelectionMode.Partial}
            deleteKeyCode={null} // tables are removed with the buttons, never by a stray Backspace
            zoomOnDoubleClick={false} // double-click on a table header selects its group
            minZoom={0.05}
            maxZoom={2}
            fitView
            colorMode={theme}
            proOptions={{ hideAttribution: true }}
          >
            <Background variant={BackgroundVariant.Dots} gap={22} size={1.2} color={theme === "dark" ? "#1b2640" : "#cbd5e1"} />
            <Controls position="bottom-left" />
            <MiniMap pannable zoomable nodeColor="#4f46e5" maskColor={theme === "dark" ? "rgba(7,11,20,0.7)" : "rgba(241,245,249,0.7)"} />
          </ReactFlow>
        </main>

        {/* Selected table details */}
        {sel && (
          <aside className="flex w-[300px] shrink-0 flex-col border-l border-slate-800 bg-surface">
            <div className="border-b border-slate-800 px-4 py-3">
              <div className="flex items-start justify-between">
                <div className="min-w-0">
                  <div className="truncate text-[14px] font-semibold text-strong">{sel.displayName}</div>
                  <div className="mono truncate text-[11px] text-slate-400">{sel.logicalName}</div>
                </div>
                <button onClick={() => setSelected(null)} className="text-slate-500 hover:text-strong">
                  <X size={15} />
                </button>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-2 text-center text-[11px]">
                <div className="rounded bg-slate-900 py-1.5"><div className="text-[15px] text-strong">{sel.columns.length}</div>columns</div>
                <div className="rounded bg-slate-900 py-1.5"><div className="text-[15px] text-strong">{sel.columns.filter((c) => c.targets?.length).length}</div>lookups</div>
                <div className="rounded bg-slate-900 py-1.5"><div className="text-[15px] text-strong">{sel.columns.filter((c) => isPolymorphic(c)).length}</div>polymorphic</div>
              </div>
              <button
                onClick={() => setCodeFor(sel.logicalName)}
                title="Create, retrieve, update and delete samples for this table"
                className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-[12px] font-medium text-white hover:bg-indigo-500"
              >
                <Code2 size={14} /> Generate CRUD code
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">
              <Section title={`References (${outgoingAll.length})`}>
                <input
                  value={outgoingQ}
                  onChange={(e) => setOutgoingQ(e.target.value)}
                  placeholder="Filter…"
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 outline-none focus:border-indigo-500"
                />
                <div className="space-y-0.5">
                  {outgoing.map(({ column: c, target }) => {
                    const here = inDiagram.has(target);
                    return (
                      <button
                        key={`${c.logicalName}->${target}`}
                        onClick={() => (here ? selectTable(target) : addTables([target]))}
                        title={here ? "Already in the diagram: show this table" : "Add this table to the diagram"}
                        className="flex w-full items-center justify-between rounded px-2 py-1 text-left hover:bg-slate-800"
                      >
                        <span className="min-w-0">
                          <span className={`mono block truncate text-[11.5px] ${here ? "text-slate-400" : "text-slate-200"}`}>{target}</span>
                          <span className="mono block truncate text-[10px] text-slate-500">
                            via {c.logicalName}
                            {isPolymorphic(c) ? " · polymorphic" : ""}
                          </span>
                        </span>
                        <span className={here ? "text-slate-500" : "text-indigo-400"}>{here ? "›" : "+"}</span>
                      </button>
                    );
                  })}
                  {!outgoingAll.length && <div className="text-slate-500">This table has no lookups.</div>}
                </div>
              </Section>
              <Section title={`Referenciada por (${sel.relationships.filter((r) => r.kind === "1:N").length})`}>
                <input
                  value={incomingQ}
                  onChange={(e) => setIncomingQ(e.target.value.toLowerCase())}
                  placeholder="Filter…"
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
                  {!incoming.length && <div className="text-slate-500">Nothing new to add.</div>}
                </div>
              </Section>
              <Section title="Display">
                <Btn onClick={() => toggleCompact(sel.logicalName)}>
                  {compact.has(sel.logicalName) ? "Show columns" : "Abstract (box only)"}
                </Btn>
              </Section>
              <Section title="Details">
                <div className="space-y-1 text-[11.5px] text-slate-400">
                  <div>PK: <span className="mono text-slate-200">{sel.primaryIdAttribute}</span></div>
                  <div>Name: <span className="mono text-slate-200">{sel.primaryNameAttribute ?? "-"}</span></div>
                  <div>Updated: <span className="text-slate-200">{new Date(sel.fetchedAt).toLocaleString()}</span></div>
                </div>
              </Section>
            </div>
          </aside>
        )}

        {/* Selected relationship details */}
        {!sel && edgeInfo && (() => {
          const { e, src, tgt, column, rel } = edgeInfo;
          const color = edgeColors.get(e.id) ?? "#8b5cf6";
          const kindLabel = e.kind === "N:N" ? "Many-to-many (N:N)" : "Many-to-one (N:1)";
          const TableLink = ({ role, name, m }: { role: string; name: string; m?: EntityMeta }) => (
            <button onClick={() => selectTable(name)} title="Show this table's details" className="flex w-full items-center justify-between rounded px-2 py-1.5 text-left hover:bg-slate-800">
              <span className="min-w-0">
                <span className="block text-[10px] uppercase tracking-wide text-slate-500">{role}</span>
                <span className="block truncate text-[12.5px] text-slate-200">{m?.displayName ?? name}</span>
                <span className="mono block truncate text-[10.5px] text-slate-500">{name}</span>
              </span>
              <span className="text-indigo-400">›</span>
            </button>
          );
          const Row = ({ k, v }: { k: string; v?: React.ReactNode }) => (
            <div>
              {k}: <span className="mono text-slate-200">{v ?? "-"}</span>
            </div>
          );
          return (
            <aside className="flex w-[300px] shrink-0 flex-col border-l border-slate-800 bg-surface">
              <div className="border-b border-slate-800 px-4 py-3">
                <div className="flex items-start justify-between">
                  <div className="min-w-0">
                    <div className="truncate text-[14px] font-semibold text-strong">{column?.displayName ?? rel?.schemaName ?? e.label}</div>
                    <div className="mono truncate text-[11px] text-slate-400">{rel?.schemaName ?? e.label}</div>
                  </div>
                  <button onClick={() => setSelectedEdge(null)} className="text-slate-500 hover:text-strong">
                    <X size={15} />
                  </button>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
                  <span className="rounded px-2 py-0.5" style={{ background: `${color}26`, color }}>{kindLabel}</span>
                  {e.polymorphic && <span className="rounded bg-amber-500/15 px-2 py-0.5 text-amber-400">polymorphic</span>}
                  {e.required && <span className="rounded bg-rose-500/15 px-2 py-0.5 text-rose-300">required</span>}
                  {rel && <span className="rounded bg-slate-900 px-2 py-0.5 text-slate-400">{rel.isCustom ? "custom" : "system"}</span>}
                </div>
              </div>
              <div className="flex-1 overflow-y-auto">
                <Section title="Tables">
                  <div className="space-y-0.5">
                    <TableLink role={e.kind === "N:N" ? "Table 1" : "Referencing (many)"} name={e.source} m={src} />
                    <TableLink role={e.kind === "N:N" ? "Table 2" : "Referenced (one)"} name={e.target} m={tgt} />
                  </div>
                </Section>
                {e.kind === "N:1" && (
                  <Section title="Lookup column">
                    <div className="space-y-1 text-[11.5px] text-slate-400">
                      <Row k="Column" v={e.column} />
                      <Row k="Display name" v={column?.displayName} />
                      <Row k="Type" v={column?.type} />
                      <Row k="Requirement" v={column?.required} />
                      {column?.targets && column.targets.length > 1 && <Row k="Targets" v={column.targets.join(", ")} />}
                    </div>
                  </Section>
                )}
                <Section title="Relationship">
                  <div className="space-y-1 text-[11.5px] text-slate-400">
                    <Row k="Schema name" v={rel?.schemaName} />
                    {e.kind === "N:N" ? (
                      <Row k="Intersect table" v={rel?.intersectEntity} />
                    ) : (
                      <>
                        <Row k="Referencing" v={rel ? `${rel.referencingEntity}.${rel.referencingAttribute}` : undefined} />
                        <Row k="Referenced" v={rel?.referencedEntity} />
                      </>
                    )}
                    {!rel && <div className="text-slate-500">Relationship metadata not found for this line.</div>}
                  </div>
                </Section>
              </div>
            </aside>
          );
        })()}
      </div>

      {ask && (
        <RelatedPicker
          display={ask.display}
          items={ask.items}
          cancelLabel={ask.afterAdd ? "Keep only the table" : "Cancel"}
          labelOf={(n) => entityMap.get(n)?.displayName ?? meta[n]?.displayName ?? n}
          onCancel={() => setAsk(null)}
          onConfirm={(names, twoLevels) => {
            setAsk(null);
            addTables(names, twoLevels ? 1 : 0, "Adding related tables…");
          }}
        />
      )}

      {dialog === "open" && (
        <Modal title="Open diagram" onClose={() => setDialog(null)}>
          <div className="space-y-2">
            {saved.map((s) => (
              <div key={s.file} className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-2 hover:border-indigo-500/60">
                <button className="min-w-0 flex-1 text-left" onClick={async () => (await canDiscard()) && loadFile(await api.getDiagram(s.file))}>
                  <div className="truncate text-slate-100">{s.name}</div>
                  <div className="text-[11px] text-slate-500">
                    {s.environment} · {s.tables} tables · {new Date(s.updatedAt).toLocaleString()}
                  </div>
                </button>
                <button
                  className="text-slate-600 hover:text-rose-400"
                  onClick={async () => {
                    if (!(await confirmAsk({ title: "Delete diagram", message: `Delete "${s.name}" from the project folder? This cannot be undone.`, confirmLabel: "Delete", danger: true }))) return;
                    await api.deleteDiagram(s.file);
                    setSaved(await api.listDiagrams());
                  }}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
            {!saved.length && <div className="text-slate-500">No saved diagrams yet.</div>}
            <div className="pt-2">
              <Btn onClick={() => fileInput.current?.click()}>
                <FolderOpen size={14} /> Import a .dverd file
              </Btn>
              <input
                ref={fileInput}
                type="file"
                accept=".dverd"
                hidden
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  try {
                    loadFile(JSON.parse(await f.text()));
                  } catch {
                    setError("Invalid JSON.");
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
            <Btn primary onClick={() => navigator.clipboard.writeText(dialog === "mermaid" ? mermaid : markdown)}>Copy</Btn>
            <Btn onClick={() => (dialog === "mermaid" ? download(`${slug(name)}.mmd`, mermaid) : download(`${slug(name)}.md`, markdown, "text/markdown"))}>
              <Download size={14} /> Download {dialog === "mermaid" ? ".mmd" : ".md"}
            </Btn>
            {dialog === "mermaid" && (
              <a className="rounded-lg border border-slate-700 px-3 py-1.5 text-[12px] text-slate-300 hover:bg-slate-800" href="https://mermaid.live" target="_blank" rel="noreferrer">
                Open mermaid.live
              </a>
            )}
          </div>
          <pre className="mono max-h-[60vh] overflow-auto rounded-lg bg-black/40 p-3 text-[11.5px] text-slate-300">{dialog === "mermaid" ? mermaid : markdown}</pre>
        </Modal>
      )}

      {ctxMenu && meta[ctxMenu.table] && (() => {
        const t = ctxMenu.table;
        const m = meta[t];
        const run = (f: () => void) => () => (setCtxMenu(null), f());
        const items: { icon: React.ReactNode; label: string; onClick: () => void; danger?: boolean; sep?: boolean }[] = [
          { icon: <Code2 size={14} />, label: "Generate CRUD code…", onClick: run(() => setCodeFor(t)) },
          { icon: <Info size={14} />, label: "Show details", onClick: run(() => selectTable(t)), sep: true },
          { icon: <Group size={14} />, label: "Select group", onClick: run(() => selectGroup(t)) },
          { icon: <Workflow size={14} />, label: "Expand lookups…", onClick: run(() => actions.expand(t)) },
          compact.has(t)
            ? { icon: <Maximize2 size={14} />, label: "Show columns", onClick: run(() => toggleCompact(t)) }
            : { icon: <Minimize2 size={14} />, label: "Abstract (box only)", onClick: run(() => toggleCompact(t)) },
          { icon: <X size={14} />, label: "Remove from diagram", onClick: run(() => removeTable(t)), danger: true, sep: true },
        ];
        const W = 230;
        const H = 34 + items.length * 30;
        const left = Math.min(ctxMenu.x, window.innerWidth - W - 8);
        const top = Math.min(ctxMenu.y, window.innerHeight - H - 8);
        return (
          <div
            role="menu"
            className="fixed z-[90] w-[230px] overflow-hidden rounded-xl border border-slate-700 bg-slate-900/95 py-1 text-[12.5px] shadow-2xl backdrop-blur"
            style={{ left, top }}
            onPointerDown={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
          >
            <div className="truncate px-3 pb-1.5 pt-1 text-[11px] text-slate-500">
              {m.displayName} <span className="mono">· {t}</span>
            </div>
            {items.map((it) => (
              <div key={it.label}>
                {it.sep && <div className="my-1 border-t border-slate-800" />}
                <button
                  role="menuitem"
                  onClick={it.onClick}
                  className={`flex w-full items-center gap-2.5 px-3 py-1.5 text-left hover:bg-slate-800 ${it.danger ? "text-rose-300" : "text-slate-200"}`}
                >
                  <span className={it.danger ? "text-rose-400" : "text-slate-400"}>{it.icon}</span>
                  {it.label}
                </button>
              </div>
            ))}
          </div>
        );
      })()}

      {codeInput && (
        <Modal title={`CRUD code · ${codeInput.meta.displayName} (${codeInput.meta.logicalName})`} wide onClose={() => setCodeFor(null)}>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Segmented<CodeLang>
              value={codeLang}
              onChange={setCodeLang}
              options={[
                ["csharp", "C# SDK"],
                ["webapi", "Web API"],
                ["xrm", "Xrm.WebApi"],
              ]}
            />
            <Segmented<CrudOp>
              value={codeOp}
              onChange={setCodeOp}
              options={[
                ["create", "Create"],
                ["retrieve", "Retrieve"],
                ["retrieveMultiple", "Retrieve multiple"],
                ["update", "Update"],
                ["delete", "Delete"],
              ]}
            />
            <Btn primary onClick={() => navigator.clipboard.writeText(code)}>Copy</Btn>
          </div>
          <div className="mb-2 text-[11px] text-slate-500">
            Uses the {codeInput.columns.length} columns shown on the card (change them with the column filters). Read-only columns are left out of create and update.
          </div>
          {codeLang !== "csharp" && needsRefresh(codeInput) && (
            <div className="mb-2 flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11.5px] text-amber-200">
              <AlertTriangle size={14} className="shrink-0" />
              Some Web API names (entity sets / navigation properties) are missing from the cached metadata. Re-sync the diagram to fill them in.
            </div>
          )}
          <pre className="mono max-h-[60vh] overflow-auto rounded-lg bg-black/40 p-3 text-[11.5px] text-slate-300">{code}</pre>
        </Modal>
      )}

      {dialog === "diff" && (
        <Modal title="Re-sync" wide onClose={() => setDialog(null)}>
          {(
            <div className="space-y-4">
              <div className="text-slate-400">{diffs.length} table(s) changed since the last load. The diagram has been updated; save to keep the changes.</div>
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
      {notice && (
        <Modal title={notice.title} narrow onClose={() => setNotice(null)}>
          <div className="flex items-start gap-3">
            <CheckCircle2 size={20} className="mt-0.5 shrink-0 text-emerald-400" />
            <p className="text-slate-300">{notice.message}</p>
          </div>
          <div className="mt-5 flex justify-end">
            <Btn primary onClick={() => setNotice(null)}>
              OK
            </Btn>
          </div>
        </Modal>
      )}

      {envDialog && !browserMode && (
        <EnvManager
          envs={envs}
          confirmAsk={confirmAsk}
          onClose={() => setEnvDialog(false)}
          onChanged={reloadEnvs}
        />
      )}

      {confirmState && (
        <Modal title={confirmState.title} onClose={() => answerConfirm(false)}>
          <p className="mb-5 text-slate-300">{confirmState.message}</p>
          <div className="flex justify-end gap-2">
            <Btn onClick={() => answerConfirm(false)}>Cancel</Btn>
            <button
              autoFocus
              onClick={() => answerConfirm(true)}
              className={`flex shrink-0 items-center whitespace-nowrap rounded-lg px-3 py-1.5 text-[12px] font-medium text-white ${
                confirmState.danger ? "bg-rose-600 hover:bg-rose-500" : "bg-indigo-600 hover:bg-indigo-500"
              }`}
            >
              {confirmState.confirmLabel}
            </button>
          </div>
        </Modal>
      )}
    </ActionsCtx.Provider>
  );
}

export default function App(props: AppProps) {
  return (
    <ReactFlowProvider>
      <Inner {...props} />
    </ReactFlowProvider>
  );
}
