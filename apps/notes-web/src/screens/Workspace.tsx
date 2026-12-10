import { useState, type DragEvent, type Dispatch } from "react";
import { useContextMenu } from "../ContextMenu";
import { Icon, type IconName } from "../icons";
import { TYPE_PAGE, TYPE_TAB, dragHas } from "../notes/dnd";
import { pathOf, type Folder } from "../notes/tree";
import type { Entry, Page } from "../notes/types";
import { MAX_GROUPS, type Action, type Group, type Workspace as WorkspaceState } from "../notes/workspace";
import { Editor } from "./Editor";

type Props = {
  ws: WorkspaceState;
  dispatch: Dispatch<Action>;
  pages: Map<string, Entry<Page>>;
  folders: Folder[];
  onEdit: (id: string, patch: Partial<Pick<Page, "title" | "body" | "notebook">>) => void;
  onNewPage: () => void;
};

function BarButton({ icon, label, onClick, disabled }: { icon: IconName; label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" aria-label={label} title={label} disabled={disabled} onClick={onClick} className="grid w-8 shrink-0 place-items-center text-muted hover:bg-hair hover:text-ink disabled:opacity-30 disabled:hover:bg-transparent">
      <Icon name={icon} />
    </button>
  );
}

export function Workspace({ ws, dispatch, pages, folders, onEdit, onNewPage }: Props) {
  const cm = useContextMenu();
  /** Where a drag would land: a group, and the position among its tabs (null = the end). */
  const [dropAt, setDropAt] = useState<{ group: string; index: number | null } | null>(null);
  const canSplit = ws.groups.length < MAX_GROUPS;

  function receive(e: DragEvent, group: string, index?: number) {
    e.preventDefault();
    e.stopPropagation();
    setDropAt(null);
    const tab = e.dataTransfer.getData(TYPE_TAB);
    if (tab) {
      try {
        const { page, from } = JSON.parse(tab) as { page: string; from: string };
        if (typeof page === "string" && typeof from === "string") dispatch({ type: "move", page, from, to: group, index });
      } catch {
        /* not ours */
      }
      return;
    }
    const page = e.dataTransfer.getData(TYPE_PAGE);
    if (page && pages.has(page)) dispatch({ type: "open", page, group });
  }

  function over(e: DragEvent, group: string, index: number | null) {
    if (!dragHas(e, TYPE_TAB, TYPE_PAGE)) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = "move";
    setDropAt((d) => (d && d.group === group && d.index === index ? d : { group, index }));
  }

  const split = (group: string, dir: "row" | "col") => dispatch({ type: "split", group, dir, id: crypto.randomUUID() });

  function tabMenu(g: Group, page: string, e: React.MouseEvent) {
    cm.show(e, [
      { label: "Close", icon: "x", hint: "Alt W", onSelect: () => dispatch({ type: "close", group: g.id, page }) },
      { label: "Close others", onSelect: () => dispatch({ type: "closeOthers", group: g.id, page }) },
      { label: "Close all", onSelect: () => dispatch({ type: "closeAll", group: g.id }) },
      "sep",
      ...(canSplit
        ? ([
            { label: "Split right", icon: "split-right", hint: "Ctrl \\", onSelect: () => { dispatch({ type: "activate", group: g.id, page }); split(g.id, "row"); } },
            { label: "Split down", icon: "split-down", onSelect: () => { dispatch({ type: "activate", group: g.id, page }); split(g.id, "col"); } },
          ] as const)
        : []),
    ]);
  }

  return (
    <div className={`flex min-h-[80dvh] min-w-0 md:min-h-0 ${ws.dir === "row" ? "flex-row" : "flex-col"}`}>
      {ws.groups.map((g, gi) => {
        const focused = g.id === ws.focus;
        const active = g.active ? pages.get(g.active) : undefined;
        return (
          <section
            key={g.id}
            aria-label={`Editor group ${gi + 1}`}
            onPointerDownCapture={() => dispatch({ type: "focus", group: g.id })}
            onDragOver={(e) => over(e, g.id, null)}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropAt((d) => (d?.group === g.id ? null : d));
            }}
            onDrop={(e) => receive(e, g.id)}
            className={`flex min-h-0 min-w-0 flex-1 flex-col ${gi > 0 ? (ws.dir === "row" ? "border-l border-hair" : "border-t border-hair") : ""} ${dropAt?.group === g.id && dropAt.index === null ? "outline-2 -outline-offset-2 outline-ink outline-dashed" : ""}`}
          >
            <div role="tablist" aria-label="Open pages" className="flex h-9 shrink-0 items-stretch overflow-x-auto border-b border-hair bg-side">
              {g.tabs.map((id, i) => {
                const p = pages.get(id);
                if (!p) return null;
                const on = g.active === id;
                const where = [...pathOf(folders, p.data.notebook).map((f) => f.data.name), p.data.title || "Untitled"].join(" / ");
                return (
                  <div
                    key={id}
                    role="tab"
                    tabIndex={0}
                    aria-selected={on}
                    title={where}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData(TYPE_TAB, JSON.stringify({ page: id, from: g.id }));
                      e.dataTransfer.setData("text/plain", p.data.title || "Untitled");
                    }}
                    onDragEnd={() => setDropAt(null)}
                    onDragOver={(e) => {
                      const r = e.currentTarget.getBoundingClientRect();
                      over(e, g.id, e.clientX < r.left + r.width / 2 ? i : i + 1);
                    }}
                    onDrop={(e) => {
                      const r = e.currentTarget.getBoundingClientRect();
                      receive(e, g.id, e.clientX < r.left + r.width / 2 ? i : i + 1);
                    }}
                    onClick={() => dispatch({ type: "activate", group: g.id, page: id })}
                    onAuxClick={(e) => {
                      if (e.button === 1) {
                        e.preventDefault();
                        dispatch({ type: "close", group: g.id, page: id });
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        dispatch({ type: "activate", group: g.id, page: id });
                      }
                    }}
                    onContextMenu={(e) => tabMenu(g, id, e)}
                    className={`group relative flex h-full min-w-[110px] max-w-[210px] shrink-0 cursor-pointer items-center gap-2 border-r border-hair pr-1 pl-3 text-[13px] ${
                      on ? `bg-paper text-ink ${focused ? "shadow-[inset_0_2px_0_var(--color-ink)]" : "shadow-[inset_0_2px_0_var(--color-hair)]"}` : "text-muted hover:bg-hair/40"
                    }`}
                  >
                    {dropAt?.group === g.id && dropAt.index === i && <span aria-hidden className="absolute inset-y-0 left-0 w-0.5 bg-ink" />}
                    {dropAt?.group === g.id && dropAt.index === i + 1 && i === g.tabs.length - 1 && <span aria-hidden className="absolute inset-y-0 right-0 w-0.5 bg-ink" />}
                    <Icon name="file" />
                    <span className="min-w-0 flex-1 truncate">{p.data.title || "Untitled"}</span>
                    <button
                      type="button"
                      aria-label={`Close ${p.data.title || "Untitled"}`}
                      title="Close"
                      onClick={(e) => {
                        e.stopPropagation();
                        dispatch({ type: "close", group: g.id, page: id });
                      }}
                      className={`grid size-6 place-items-center hover:bg-hair ${on ? "" : "opacity-0 group-hover:opacity-100 focus:opacity-100"}`}
                    >
                      <Icon name="x" />
                    </button>
                  </div>
                );
              })}
              <span
                className="min-w-4 flex-1"
                onDragOver={(e) => over(e, g.id, g.tabs.length)}
                onDrop={(e) => receive(e, g.id, g.tabs.length)}
              />
              <BarButton icon="plus" label="New page" onClick={() => { dispatch({ type: "focus", group: g.id }); onNewPage(); }} />
              <BarButton icon="split-right" label="Split right (Ctrl \)" disabled={!g.active || !canSplit} onClick={() => split(g.id, "row")} />
              <BarButton icon="split-down" label="Split down" disabled={!g.active || !canSplit} onClick={() => split(g.id, "col")} />
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto">
              {active ? (
                <Editor key={`${g.id}:${active.id}`} page={active} onChange={(patch) => onEdit(active.id, patch)} />
              ) : (
                <div className="grid h-full min-h-[40dvh] place-items-center text-muted">
                  <div className="flex flex-col items-center gap-5">
                    <Icon name="file" size={6} className="opacity-30" />
                    <button onClick={() => { dispatch({ type: "focus", group: g.id }); onNewPage(); }} aria-label="New page" title="New page" className="grid size-10 place-items-center border border-hair hover:border-ink hover:text-ink">
                      <Icon name="file-plus" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>
        );
      })}
      {cm.menu}
    </div>
  );
}
