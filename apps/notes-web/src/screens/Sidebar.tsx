import { useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent } from "react";
import { useContextMenu, type MenuItem } from "../ContextMenu";
import { Icon, type IconName } from "../icons";
import { TYPE_FOLDER, TYPE_PAGE, dragHas } from "../notes/dnd";
import type { useNotes } from "../notes/store";
import { isCanvas, searchText } from "../notes/page";
import { canMoveFolder, childFolders, childPages, pathOf, subtree, type Folder } from "../notes/tree";
import type { Entry, Page } from "../notes/types";
import { Logo } from "../ui";

type Notes = ReturnType<typeof useNotes>;
type Creating = { parent: string | null; kind: "page" | "canvas" | "folder" };
type Drag = { kind: "page" | "folder"; id: string };
const ROOT = "\u0000root";

const INDENT = 14;
const pad = (depth: number) => ({ paddingLeft: 8 + depth * INDENT });

const quiet = "text-muted hover:text-ink";

/** Small icon-only button used for row actions. */
function IconBtn({ icon, label, onClick }: { icon: IconName; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={`grid size-7 place-items-center hover:bg-hair ${quiet}`}
    >
      <Icon name={icon} />
    </button>
  );
}

/** The box that appears in the tree to name something new, or to rename it. Enter saves, Esc cancels. */
function InlineInput({ icon, depth, initial = "", label, onSubmit, onCancel }: { icon: IconName; depth: number; initial?: string; label: string; onSubmit: (name: string) => void; onCancel: () => void }) {
  const done = useRef(false);
  const finish = (name: string | null) => {
    if (done.current) return;
    done.current = true;
    if (name === null) onCancel();
    else onSubmit(name);
  };
  return (
    <li role="none">
      <div style={pad(depth)} className="flex h-7 items-center gap-2 pr-2">
        <Icon name={icon} />
        <input
          autoFocus
          aria-label={label}
          defaultValue={initial}
          onFocus={(e) => e.currentTarget.select()}
          onKeyDown={(e) => {
            if (e.key === "Enter") finish(e.currentTarget.value);
            else if (e.key === "Escape") finish(null);
          }}
          onBlur={(e) => finish(e.currentTarget.value)}
          className="h-6 min-w-0 flex-1 border border-ink bg-paper px-1.5 text-[13px] outline-none"
        />
      </div>
    </li>
  );
}

export function Sidebar({
  notes,
  activeId,
  onOpen,
  onOpenSide,
  onExportPage,
  reveal,
  onCollapse,
}: {
  notes: Notes;
  activeId: string | null;
  onOpen: (id: string) => void;
  onOpenSide: (id: string) => void;
  onExportPage: (p: Entry<Page>) => void;
  /** Ask to show a page in the tree: open its folders and scroll to it. */
  reveal: { id: string; n: number } | null;
  onCollapse: () => void;
}) {
  const folders = notes.notebooks;
  const pages = notes.pages;
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [creating, setCreating] = useState<Creating | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const cm = useContextMenu();

  const expand = (id: string) => setOpen((o) => (o.has(id) ? o : new Set(o).add(id)));
  const toggle = (id: string) =>
    setOpen((o) => {
      const next = new Set(o);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  useEffect(() => {
    const p = reveal && pages.find((x) => x.id === reveal.id);
    if (!reveal || !p) return;
    setQuery("");
    setOpen((o) => new Set([...o, ...pathOf(folders, p.data.notebook).map((f) => f.id)]));
    const go = () => document.querySelector(`[data-page-id="${CSS.escape(reveal.id)}"]`)?.scrollIntoView({ block: "nearest" });
    requestAnimationFrame(() => requestAnimationFrame(go));
  }, [reveal]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── actions

  function startCreate(parent: string | null, kind: Creating["kind"]) {
    if (parent) expand(parent);
    setRenaming(null);
    setCreating({ parent, kind });
  }

  function commitCreate(name: string) {
    const c = creating;
    setCreating(null);
    const title = name.trim();
    if (!c || !title) return;
    if (c.kind === "folder") expand(notes.createNotebook(title, c.parent));
    else if (c.kind === "canvas") onOpen(notes.createCanvas(c.parent ?? "", title));
    else onOpen(notes.createPage(c.parent ?? "", title));
  }

  async function removeFolder(f: Folder) {
    const { folderIds, pageIds } = subtree(folders, pages, f.id);
    const what = pageIds.length || folderIds.length > 1 ? `“${f.data.name}” and everything in it (${pageIds.length} page${pageIds.length === 1 ? "" : "s"})` : `“${f.data.name}”`;
    if (!confirm(`Delete ${what}? This can't be undone.`)) return;
    await notes.remove([...pageIds, ...folderIds.slice().reverse()]);
  }

  async function removePage(p: Entry<Page>) {
    if (!confirm(`Delete “${p.data.title || "Untitled"}”? This can't be undone.`)) return;
    await notes.remove([p.id]);
  }

  // ── drag and drop: pages and folders move into folders (or back to the top level)

  const containerOf = (d: Drag): string | null => {
    if (d.kind === "page") {
      const p = pages.find((x) => x.id === d.id);
      return p && folders.some((f) => f.id === p.data.notebook) ? p.data.notebook : null;
    }
    const f = folders.find((x) => x.id === d.id);
    return f?.data.parent && folders.some((x) => x.id === f.data.parent) ? f.data.parent : null;
  };

  function canDrop(target: string | null): boolean {
    if (!drag) return false;
    if (containerOf(drag) === target) return false; // already there
    return drag.kind === "page" || canMoveFolder(folders, drag.id, target);
  }

  function dragStart(e: DragEvent, kind: Drag["kind"], id: string, label: string) {
    e.stopPropagation();
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData(kind === "page" ? TYPE_PAGE : TYPE_FOLDER, id);
    e.dataTransfer.setData("text/plain", label); // some browsers refuse to start a drag with no plain text
    setDrag({ kind, id });
  }

  const dragEnd = () => {
    setDrag(null);
    setOver(null);
  };

  function dragOver(e: DragEvent, target: string | null) {
    if (!dragHas(e, TYPE_PAGE, TYPE_FOLDER)) return;
    e.stopPropagation();
    if (!canDrop(target)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    setOver(target ?? ROOT);
  }

  function drop(e: DragEvent, target: string | null) {
    if (!dragHas(e, TYPE_PAGE, TYPE_FOLDER)) return;
    e.preventDefault();
    e.stopPropagation();
    if (drag && canDrop(target)) {
      if (drag.kind === "page") notes.editPage(drag.id, { notebook: target ?? "" });
      else notes.moveNotebook(drag.id, target);
      if (target) expand(target);
    }
    dragEnd();
  }

  // ── menus

  const pageMenu = (p: Entry<Page>): MenuItem[] => [
    { label: "Open", icon: "file", onSelect: () => onOpen(p.id) },
    { label: "Open to the side", icon: "split-right", hint: "Ctrl \\", onSelect: () => onOpenSide(p.id) },
    "sep",
    { label: "Rename", icon: "edit", hint: "F2", onSelect: () => setRenaming(p.id) },
    { label: "Duplicate", icon: "copy", onSelect: () => { const id = notes.duplicatePage(p.id); if (id) onOpen(id); } },
    { label: isCanvas(p.data) ? "Export as SVG" : "Export as markdown", icon: "download", onSelect: () => onExportPage(p) },
    "sep",
    { label: "Delete", icon: "trash", hint: "Del", onSelect: () => void removePage(p) },
  ];

  const folderMenu = (f: Folder): MenuItem[] => [
    { label: "New page", icon: "file-plus", onSelect: () => startCreate(f.id, "page") },
    { label: "New drawing", icon: "canvas", onSelect: () => startCreate(f.id, "canvas") },
    { label: "New folder", icon: "folder-plus", onSelect: () => startCreate(f.id, "folder") },
    "sep",
    { label: "Rename", icon: "edit", hint: "F2", onSelect: () => setRenaming(f.id) },
    "sep",
    { label: "Delete", icon: "trash", hint: "Del", onSelect: () => void removeFolder(f) },
  ];

  const rootMenu: MenuItem[] = [
    { label: "New page", icon: "file-plus", onSelect: () => startCreate(null, "page") },
    { label: "New drawing", icon: "canvas", onSelect: () => startCreate(null, "canvas") },
    { label: "New folder", icon: "folder-plus", onSelect: () => startCreate(null, "folder") },
  ];

  const rowKeys = (rename: () => void, remove: () => void) => (e: KeyboardEvent) => {
    if (e.key === "F2") {
      e.preventDefault();
      rename();
    } else if (e.key === "Delete" || (e.key === "Backspace" && e.metaKey)) {
      e.preventDefault();
      remove();
    }
  };

  // ── rendering

  function renderPage(p: Entry<Page>, depth: number, container: string | null) {
    if (renaming === p.id) {
      return (
        <InlineInput
          key={p.id}
          icon={isCanvas(p.data) ? "canvas" : "file"}
          depth={depth}
          label="Page name"
          initial={p.data.title}
          onSubmit={(name) => {
            setRenaming(null);
            if (name.trim()) notes.editPage(p.id, { title: name.trim() });
          }}
          onCancel={() => setRenaming(null)}
        />
      );
    }
    const active = p.id === activeId;
    return (
      <li key={p.id} role="none">
        <button
          role="treeitem"
          data-page-id={p.id}
          aria-level={depth + 1}
          aria-selected={active}
          draggable
          onDragStart={(e) => dragStart(e, "page", p.id, p.data.title || "Untitled")}
          onDragEnd={dragEnd}
          onDragOver={(e) => dragOver(e, container)}
          onDrop={(e) => drop(e, container)}
          onClick={() => onOpen(p.id)}
          onContextMenu={(e) => cm.show(e, pageMenu(p))}
          onKeyDown={rowKeys(() => setRenaming(p.id), () => void removePage(p))}
          style={pad(depth)}
          className={`flex h-7 w-full cursor-grab items-center gap-2 pr-2 text-left text-[13.5px] active:cursor-grabbing ${drag?.id === p.id ? "opacity-40" : ""} ${active ? "bg-ink text-paper" : "hover:bg-hair/50"}`}
        >
          <Icon name={isCanvas(p.data) ? "canvas" : "file"} />
          <span className="truncate">{p.data.title || <span className={active ? "opacity-60" : "text-muted"}>Untitled</span>}</span>
        </button>
      </li>
    );
  }

  function renderFolder(f: Folder, depth: number) {
    if (renaming === f.id) {
      return (
        <InlineInput
          key={f.id}
          icon="folder"
          depth={depth}
          label="Folder name"
          initial={f.data.name}
          onSubmit={(name) => {
            setRenaming(null);
            if (name.trim()) notes.renameNotebook(f.id, name.trim());
          }}
          onCancel={() => setRenaming(null)}
        />
      );
    }
    const isOpen = open.has(f.id);
    return (
      <li key={f.id} role="none" className={over === f.id ? "bg-hair/60 outline-2 -outline-offset-2 outline-ink outline-dashed" : ""}>
        <div
          className={`group flex items-center hover:bg-hair/50 ${drag?.id === f.id ? "opacity-40" : ""}`}
          onDragOver={(e) => dragOver(e, f.id)}
          onDrop={(e) => drop(e, f.id)}
        >
          <button
            role="treeitem"
            aria-level={depth + 1}
            aria-expanded={isOpen}
            draggable
            onDragStart={(e) => dragStart(e, "folder", f.id, f.data.name)}
            onDragEnd={dragEnd}
            onClick={() => toggle(f.id)}
            onContextMenu={(e) => cm.show(e, folderMenu(f))}
            onKeyDown={rowKeys(() => setRenaming(f.id), () => void removeFolder(f))}
            style={pad(depth)}
            className="flex h-7 min-w-0 flex-1 cursor-grab items-center gap-1.5 pr-1 text-left text-[13.5px] active:cursor-grabbing"
          >
            <Icon name={isOpen ? "chevron-down" : "chevron-right"} className="text-muted" />
            <Icon name="folder" />
            <span className="truncate font-medium">{f.data.name}</span>
          </button>
          <span className="flex opacity-0 transition-opacity duration-100 group-focus-within:opacity-100 group-hover:opacity-100">
            <IconBtn icon="file-plus" label={`New page in ${f.data.name}`} onClick={() => startCreate(f.id, "page")} />
            <IconBtn icon="folder-plus" label={`New folder in ${f.data.name}`} onClick={() => startCreate(f.id, "folder")} />
          </span>
        </div>
        {isOpen && <ul role="group">{renderChildren(f.id, depth + 1)}</ul>}
      </li>
    );
  }

  function renderChildren(parent: string | null, depth: number) {
    return (
      <>
        {creating && creating.parent === parent && (
          <InlineInput
            icon={creating.kind === "folder" ? "folder" : creating.kind === "canvas" ? "canvas" : "file"}
            depth={depth}
            label={creating.kind === "folder" ? "New folder name" : creating.kind === "canvas" ? "New drawing name" : "New page name"}
            onSubmit={commitCreate}
            onCancel={() => setCreating(null)}
          />
        )}
        {childFolders(folders, parent).map((f) => renderFolder(f, depth))}
        {childPages(pages, folders, parent).map((p) => renderPage(p, depth, parent))}
      </>
    );
  }

  // ── search runs here, over the decrypted notes in memory; nothing about it leaves the browser

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return null;
    return pages
      .map((p) => {
        const inTitle = p.data.title.toLowerCase().includes(q);
        const text = searchText(p.data);
        const at = text.toLowerCase().indexOf(q);
        if (!inTitle && at === -1) return null;
        const from = Math.max(0, at - 30);
        const snippet = at === -1 ? "" : (from > 0 ? "…" : "") + text.slice(from, at + q.length + 50);
        const where = pathOf(folders, p.data.notebook).map((f) => f.data.name).join(" / ");
        return { page: p, snippet, where, rank: inTitle ? 0 : 1 };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null)
      .sort((a, b) => a.rank - b.rank || b.page.data.updated - a.page.data.updated);
  }, [query, pages, folders]);

  const empty = folders.length === 0 && pages.length === 0 && !creating;

  return (
    <aside className="flex max-h-[45dvh] min-h-0 flex-1 flex-col border-b border-hair bg-side md:max-h-none md:border-b-0">
      <div className="@container flex h-14 shrink-0 items-center justify-between gap-2 pr-2 pl-4">
        <Logo tagClass="hidden @[300px]:inline" />
        <span className="flex shrink-0">
          <IconBtn icon="file-plus" label="New page" onClick={() => startCreate(null, "page")} />
          <IconBtn icon="canvas" label="New drawing" onClick={() => startCreate(null, "canvas")} />
          <IconBtn icon="folder-plus" label="New folder" onClick={() => startCreate(null, "folder")} />
          <IconBtn icon="sidebar" label="Hide the sidebar (Alt B)" onClick={onCollapse} />
        </span>
      </div>

      <div className="relative shrink-0 px-4 pb-2">
        <Icon name="search" className="pointer-events-none absolute top-1/2 left-6.5 -translate-y-[60%] text-muted" />
        <input
          type="search"
          aria-label="Search your notes"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && setQuery("")}
          className="h-8 w-full border border-hair bg-paper pr-2.5 pl-8 text-[13.5px] outline-none focus:border-ink"
        />
      </div>

      {results ? (
        <nav aria-label="Search results" className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
          <p className="px-2 py-1 font-mono text-[11.5px] text-muted">{results.length}</p>
          <ul>
            {results.map(({ page: p, snippet, where }) => (
              <li key={p.id}>
                <button
                  onClick={() => {
                    onOpen(p.id);
                    setQuery("");
                  }}
                  className="flex w-full items-start gap-2 px-2 py-1.5 text-left hover:bg-hair/50"
                >
                  <Icon name={isCanvas(p.data) ? "canvas" : "file"} className="mt-0.5" />
                  <span className="min-w-0">
                    <span className="block truncate text-[13.5px] font-medium">{p.data.title || "Untitled"}</span>
                    <span className="block truncate text-[12px] text-muted">{snippet || where}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </nav>
      ) : (
        <nav
          aria-label="Pages and folders"
          onContextMenu={(e) => cm.show(e, rootMenu)}
          onDragOver={(e) => dragOver(e, null)}
          onDrop={(e) => drop(e, null)}
          className={`min-h-0 flex-1 overflow-y-auto px-1 pb-2 ${over === ROOT ? "bg-hair/40 outline-2 -outline-offset-2 outline-ink outline-dashed" : ""}`}
        >
          <ul role="tree" aria-label="Pages and folders">
            {renderChildren(null, 0)}
          </ul>
          {empty && (
            <div className="grid place-items-center gap-3 px-4 py-10 text-muted">
              <Icon name="folder-plus" size={2} />
              <button onClick={() => startCreate(null, "folder")} className="underline decoration-hair decoration-2 underline-offset-4 hover:text-ink hover:decoration-ink" aria-label="New folder">
                <Icon name="plus" />
              </button>
            </div>
          )}
        </nav>
      )}
      {cm.menu}
    </aside>
  );
}
