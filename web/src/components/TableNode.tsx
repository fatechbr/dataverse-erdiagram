import { createContext, memo, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Handle, Position, useUpdateNodeInternals, type Node, type NodeProps } from "@xyflow/react";
import { ChevronDown, ChevronRight, Code2, Globe, Group, KeyRound, Maximize2, Minimize2, Plus, Workflow, X } from "lucide-react";
import type { ColumnMeta, DiagramSettings, EntityMeta } from "../../../shared/types";
import { CHOICE_TYPES, isPolymorphic, LOOKUP_TYPES, visibleColumns } from "../lib/diagram";
import { spreadHandleYs } from "../lib/handleY";

interface NodeData extends Record<string, unknown> {
  meta: EntityMeta;
  settings: DiagramSettings;
  inDiagram: Set<string>;
  search: string;
  compact: boolean;
}

interface Actions {
  toggleCompact: (table: string) => void;
  add: (tables: string[]) => void;
  expand: (table: string) => void;
  remove: (table: string) => void;
  /** Selects the table and every table connected to it, so the group can be dragged together. */
  selectGroup: (table: string) => void;
  /** Opens the CRUD code generator for the table. */
  code: (table: string) => void;
}
export const ActionsCtx = createContext<Actions>({ toggleCompact: () => {}, add: () => {}, expand: () => {}, remove: () => {}, selectGroup: () => {}, code: () => {} });

const GROUP_TITLE = "Select group: this table and all tables connected to it (or double-click the header)";

const typeColor = (t: string) => {
  if (LOOKUP_TYPES.has(t)) return "text-violet-300 bg-violet-500/10";
  if (CHOICE_TYPES.has(t)) return "text-amber-300 bg-amber-500/10";
  if (t === "DateTime") return "text-sky-300 bg-sky-500/10";
  if (["Integer", "BigInt", "Decimal", "Double", "Money"].includes(t)) return "text-emerald-300 bg-emerald-500/10";
  if (t === "Uniqueidentifier") return "text-rose-300 bg-rose-500/10";
  return "text-slate-300 bg-slate-500/10";
};

export type TableFlowNode = Node<NodeData, "table">;

function TableNodeImpl({ id, data, selected }: NodeProps<TableFlowNode>) {
  const { meta, settings, inDiagram, search, compact } = data;
  const actions = useContext(ActionsCtx);
  const update = useUpdateNodeInternals();
  const [collapsed, setCollapsed] = useState(false);
  const [toggled, setToggled] = useState<Set<string>>(new Set());

  let cols = visibleColumns(meta, settings);
  if (collapsed) cols = cols.filter((c) => c.targets?.length);
  const q = search.trim().toLowerCase();

  const optionsOpen = (c: ColumnMeta) => !!c.optionSet && (settings.showOptions !== toggled.has(c.logicalName));

  // Lookup handles are drawn on the node box (not inside the scrolling list) at the row height clamped to the visible list,
  // so a row scrolled out of view does not send its relationship line far below the table.
  const listRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef(new Map<string, HTMLDivElement>());
  const [handleY, setHandleY] = useState<Record<string, number>>({});
  const measure = useCallback(() => {
    const list = listRef.current;
    if (!list) return;
    const next = spreadHandleYs(list.offsetTop, [...rowRefs.current].map(([name, el]) => ({ name, rowMid: el.offsetTop + 14 })), list.scrollTop, list.clientHeight);
    setHandleY((prev) => {
      const keys = Object.keys(next);
      return keys.length === Object.keys(prev).length && keys.every((k) => prev[k] === next[k]) ? prev : next;
    });
  }, []);
  useLayoutEffect(measure);

  useEffect(() => {
    update(id);
  }, [id, cols.length, collapsed, toggled, settings.showOptions, compact, handleY, update]);

  if (compact) {
    // Box only. Invisible handles keep the lookup arrows leaving the table.
    const lookups = visibleColumns(meta, settings).filter((c) => c.targets?.length);
    return (
      <div
        className={`drag-handle w-[330px] rounded-xl border bg-gradient-to-r ${meta.isCustom ? "from-indigo-600/30 to-violet-600/10" : "from-slate-700/40 to-slate-800/40"} px-3 py-3 shadow-xl shadow-black/50 ${
          selected ? "border-indigo-400 ring-4 ring-indigo-500/50" : "border-slate-600/80"
        }`}
      >
        <Handle type="target" position={Position.Left} id="in" style={{ background: "#6366f1" }} />
        <Handle type="target" position={Position.Right} id="in:R" style={{ background: "#6366f1" }} />
        <Handle type="source" position={Position.Right} id="out" style={{ opacity: 0 }} />
        <Handle type="source" position={Position.Left} id="out:L" style={{ opacity: 0 }} />
        {lookups.map((c) => (
          <span key={c.logicalName}>
            <Handle type="source" position={Position.Right} id={c.logicalName} style={{ opacity: 0, background: "#a78bfa" }} />
            <Handle type="source" position={Position.Left} id={`${c.logicalName}:L`} style={{ opacity: 0, background: "#a78bfa" }} />
          </span>
        ))}
        <div className="flex items-center gap-2" onDoubleClick={() => actions.selectGroup(id)}>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[14px] font-semibold text-strong">{meta.displayName}</div>
            <div className="mono truncate text-[10.5px] text-slate-400">{meta.logicalName}</div>
          </div>
          <button title={GROUP_TITLE} className="nodrag text-slate-400 hover:text-indigo-300" onClick={() => actions.selectGroup(id)}>
            <Group size={14} />
          </button>
          <button title="Show columns" className="nodrag text-slate-400 hover:text-indigo-300" onClick={() => actions.toggleCompact(id)}>
            <Maximize2 size={14} />
          </button>
          <button title="Generate CRUD code (C#, Web API, Xrm.WebApi)" className="nodrag text-slate-400 hover:text-indigo-300" onClick={() => actions.code(id)}>
            <Code2 size={14} />
          </button>
          <button title="Remove from diagram" className="nodrag text-slate-500 hover:text-rose-400" onClick={() => actions.remove(id)}>
            <X size={14} />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`w-[330px] overflow-hidden rounded-xl border bg-node/95 shadow-xl shadow-black/50 backdrop-blur ${
        selected ? "border-indigo-400 ring-4 ring-indigo-500/50" : "border-slate-700/80"
      }`}
    >
      <Handle type="target" position={Position.Left} id="in" style={{ top: 22, background: "#6366f1" }} />
      <Handle type="target" position={Position.Right} id="in:R" style={{ top: 22, background: "#6366f1" }} />
      <Handle type="source" position={Position.Right} id="out" style={{ top: 22, opacity: 0 }} />
      <Handle type="source" position={Position.Left} id="out:L" style={{ top: 22, opacity: 0 }} />
      <div
        onDoubleClick={() => actions.selectGroup(id)}
        title="Drag to move · double-click to select the group"
        className={`drag-handle flex items-center gap-2 border-b border-slate-700/70 px-3 py-2 ${meta.isCustom ? "bg-gradient-to-r from-indigo-600/30 to-violet-600/10" : "bg-slate-800/50"}`}>
        <button className="nodrag text-slate-400 hover:text-strong" onClick={() => setCollapsed((v) => !v)}>
          {collapsed ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
        </button>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] font-semibold text-strong">{meta.displayName}</div>
          <div className="mono truncate text-[10.5px] text-slate-400">{meta.logicalName}</div>
        </div>
        <span className={`rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase ${meta.isCustom ? "bg-indigo-500/20 text-indigo-300" : "bg-slate-600/30 text-slate-300"}`}>
          {meta.isCustom ? "custom" : "system"}
        </span>
        <button title={GROUP_TITLE} className="nodrag text-slate-400 hover:text-indigo-300" onClick={() => actions.selectGroup(id)}>
          <Group size={14} />
        </button>
        <button title="Abstract: show only the box, without columns" className="nodrag text-slate-400 hover:text-indigo-300" onClick={() => actions.toggleCompact(id)}>
          <Minimize2 size={14} />
        </button>
        <button title="Expand lookups (add referenced tables)" className="nodrag text-slate-400 hover:text-indigo-300" onClick={() => actions.expand(id)}>
          <Workflow size={14} />
        </button>
        <button title="Generate CRUD code (C#, Web API, Xrm.WebApi)" className="nodrag text-slate-400 hover:text-indigo-300" onClick={() => actions.code(id)}>
          <Code2 size={14} />
        </button>
        <button title="Remove from diagram" className="nodrag text-slate-500 hover:text-rose-400" onClick={() => actions.remove(id)}>
          <X size={14} />
        </button>
      </div>

      {cols.map((c) =>
        c.targets?.length ? (
          <span key={c.logicalName}>
            <Handle type="source" position={Position.Right} id={c.logicalName} style={{ top: handleY[c.logicalName] ?? 22, background: isPolymorphic(c) ? "#f59e0b" : "#a78bfa", right: -4 }} />
            <Handle type="source" position={Position.Left} id={`${c.logicalName}:L`} style={{ top: handleY[c.logicalName] ?? 22, background: isPolymorphic(c) ? "#f59e0b" : "#a78bfa", left: -4 }} />
          </span>
        ) : null,
      )}
      <div ref={listRef} onScroll={measure} className="nowheel nodrag relative max-h-[460px] overflow-y-auto">
        {cols.length === 0 && <div className="px-3 py-3 text-slate-500">No columns match this filter</div>}
        {cols.map((c) => {
          const match = q && (c.logicalName.includes(q) || c.displayName.toLowerCase().includes(q));
          const poly = isPolymorphic(c);
          return (
            <div
              key={c.logicalName}
              ref={(el) => {
                if (!el) rowRefs.current.delete(c.logicalName);
                else if (c.targets?.length) rowRefs.current.set(c.logicalName, el);
              }}
              className={`relative border-b border-slate-800/70 px-3 py-1 ${match ? "bg-yellow-400/15" : ""} ${poly ? "bg-amber-500/[0.04]" : ""}`}>
              <div className="flex items-center gap-2">
                <span className="w-3.5 shrink-0">
                  {c.isPrimaryId ? <KeyRound size={12} className="text-yellow-400" /> : null}
                </span>
                <div className="min-w-0 flex-1" title={`${c.displayName} (${c.logicalName})`}>
                  <span className={`mono truncate text-[11.5px] ${c.isCustom ? "text-slate-100" : "text-slate-400"}`}>{c.logicalName}</span>
                  {(c.required === "SystemRequired" || c.required === "ApplicationRequired") && <span className="ml-1 text-rose-400">*</span>}
                </div>
                <span className={`shrink-0 rounded px-1.5 py-px text-[10px] ${typeColor(c.type)}`}>{c.type}</span>
              </div>

              {c.targets && c.targets.length > 0 && (
                <div className="ml-5 mt-0.5 flex flex-wrap items-center gap-1">
                  {poly && <span className="rounded bg-amber-500/20 px-1 text-[9px] font-bold uppercase text-amber-300">polymorphic</span>}
                  {c.targets.map((t) => (
                    <button
                      key={t}
                      onClick={() => !inDiagram.has(t) && actions.add([t])}
                      title={inDiagram.has(t) ? "Already in the diagram" : "Add to diagram"}
                      className={`mono flex items-center gap-0.5 rounded px-1 text-[10px] ${inDiagram.has(t) ? "bg-violet-500/15 text-violet-300" : "bg-slate-700/50 text-slate-300 hover:bg-indigo-600/40"}`}
                    >
                      → {t}
                      {!inDiagram.has(t) && <Plus size={9} />}
                    </button>
                  ))}
                </div>
              )}

              {c.optionSet && (
                <div className="ml-5 mt-0.5">
                  <button
                    onClick={() =>
                      setToggled((p) => {
                        const n = new Set(p);
                        n.has(c.logicalName) ? n.delete(c.logicalName) : n.add(c.logicalName);
                        return n;
                      })
                    }
                    className="flex items-center gap-1 text-[10px] text-amber-300/90 hover:text-amber-200"
                  >
                    {c.optionSet.isGlobal ? <Globe size={10} /> : null}
                    <span className="font-semibold uppercase">{c.optionSet.isGlobal ? "global" : "local"}</span>
                    <span className="mono text-slate-400">{c.optionSet.isGlobal ? c.optionSet.name : ""}</span>
                    <span className="text-slate-500">· {c.optionSet.options.length} options</span>
                  </button>
                  {optionsOpen(c) && (
                    <ul className="mt-0.5 space-y-px border-l border-amber-500/30 pl-2">
                      {c.optionSet.options.map((o) => (
                        <li key={o.value} className="text-[10.5px] text-slate-300">
                          <span className="mono text-slate-500">{o.value}</span> {o.label}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="flex justify-between bg-slate-900/70 px-3 py-1 text-[10px] text-slate-500">
        <span>{cols.length} of {meta.columns.length} columns</span>
        <span>PK {meta.primaryIdAttribute}</span>
      </div>
    </div>
  );
}

export const TableNode = memo(TableNodeImpl);
