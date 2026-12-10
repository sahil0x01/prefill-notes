import { useEffect, useMemo, useReducer, type ReactNode } from "react";
import type { Me } from "../api";
import { useContextMenu } from "../ContextMenu";
import { Icon, type IconName } from "../icons";
import { useNotes, type SaveState } from "../notes/store";
import { download, fileName, wordCount } from "../notes/text";
import { childFolders, childPages, pathOf } from "../notes/tree";
import type { Entry, Page } from "../notes/types";
import { activePage, initialWorkspace, reduce } from "../notes/workspace";
import { THEMES, setTheme, useTheme } from "../theme";
import { Dither, Loading } from "../ui";
import { Sidebar } from "./Sidebar";
import { Workspace } from "./Workspace";

const MB = 1024 * 1024;

function formatBytes(n: number): string {
  if (n >= 1024 * MB) return `${+(n / (1024 * MB)).toFixed(1)} GB`;
  if (n >= MB) return `${+(n / MB).toFixed(1)} MB`;
  if (n >= 1024) return `${Math.round(n / 1024)} KB`;
  return `${n} B`;
}

/** Storage as a segmented pixel bar. */
function StorageBar({ used, limit, segments = 20 }: { used: number; limit: number; segments?: number }) {
  const filled = used <= 0 ? 0 : Math.max(1, Math.round((used / limit) * segments));
  return (
    <div
      role="meter"
      aria-label="Storage used"
      aria-valuemin={0}
      aria-valuemax={limit}
      aria-valuenow={used}
      aria-valuetext={`${formatBytes(used)} of ${formatBytes(limit)}`}
      className="flex gap-[2px]"
    >
      {Array.from({ length: segments }, (_, i) => (
        <span key={i} className={`h-2 flex-1 ${i < filled ? "bg-ink" : "bg-hair"}`} />
      ))}
    </div>
  );
}

const SAVE_LABEL: Record<SaveState["kind"], string> = {
  saved: "Saved. Encrypted in this browser.",
  saving: "Saving…",
  offline: "Offline. Will retry.",
  error: "Couldn't save",
};

/** A status-bar button that is only an icon. */
function Cell({ icon, label, onClick, strong }: { icon: IconName; label: string; onClick: (e: React.MouseEvent<HTMLButtonElement>) => void; strong?: boolean }) {
  return (
    <button onClick={onClick} aria-label={label} title={label} className={`grid w-9 place-items-center hover:bg-ink hover:text-paper ${strong ? "bg-ink text-paper" : ""}`}>
      <Icon name={icon} />
    </button>
  );
}

/** A quiet status-bar readout: an icon, then its value. */
function Readout({ icon, label, children, className = "" }: { icon: IconName; label: string; children: ReactNode; className?: string }) {
  return (
    <span title={label} className={`flex items-center gap-1.5 px-2.5 text-muted ${className}`}>
      <Icon name={icon} />
      <span>{children}</span>
    </span>
  );
}

export function Shell({
  me,
  onLogout,
  onOpenSecurity,
  onUsage,
}: {
  me: Me;
  onLogout: () => void;
  onOpenSecurity: () => void;
  onUsage: (bytes: number) => void;
}) {
  const notes = useNotes(onUsage);
  const [ws, dispatch] = useReducer(reduce, undefined, () => initialWorkspace(crypto.randomUUID()));
  const theme = useTheme();
  const cm = useContextMenu();
  const { plan } = me;

  const pagesById = useMemo(() => new Map(notes.pages.map((p) => [p.id, p])), [notes.pages]);
  const pageKey = notes.pages.map((p) => p.id).sort().join();

  // pages that were deleted (here or on another device) close their tabs
  useEffect(() => {
    if (notes.status === "ready") dispatch({ type: "prune", exists: new Set(pageKey ? pageKey.split(",") : []) });
  }, [pageKey, notes.status]);

  const activeId = activePage(ws);
  const page = (activeId && pagesById.get(activeId)) || null;

  const open = (id: string) => dispatch({ type: "open", page: id });
  const openSide = (id: string) => dispatch({ type: "openSide", page: id, id: crypto.randomUUID() });
  const newPage = () => open(notes.createPage(""));

  const exportPage = (p: Entry<Page>) => download(`${fileName(p.data.title)}.md`, `# ${p.data.title || "Untitled"}\n\n${p.data.body}\n`);

  /** Everything as one markdown file, in tree order. Built in the browser; nothing is uploaded. */
  function exportAll() {
    const out: string[] = [];
    const walk = (parent: string | null, depth: number) => {
      const h = "#".repeat(Math.min(depth + 1, 6));
      for (const f of childFolders(notes.notebooks, parent)) {
        out.push(`${h} ${f.data.name}\n`);
        walk(f.id, depth + 1);
      }
      for (const p of childPages(notes.pages, notes.notebooks, parent)) out.push(`${h} ${p.data.title || "Untitled"}\n\n${p.data.body}\n`);
    };
    walk(null, 0);
    download("prefill Notes export.md", out.join("\n"));
  }

  async function removeActive() {
    if (!page || !confirm(`Delete “${page.data.title || "Untitled"}”? This can't be undone.`)) return;
    await notes.remove([page.id]);
  }

  // keyboard: Ctrl/⌘ \ splits to the right, Alt W closes the tab
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const g = ws.groups.find((x) => x.id === ws.focus);
      if ((e.ctrlKey || e.metaKey) && e.key === "\\" && g?.active) {
        e.preventDefault();
        dispatch({ type: "split", group: g.id, dir: "row", id: crypto.randomUUID() });
      } else if (e.altKey && e.key.toLowerCase() === "w" && g?.active) {
        e.preventDefault();
        dispatch({ type: "close", group: g.id, page: g.active });
      }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [ws]);

  if (notes.status === "loading") return <Loading label="Decrypting your notes" />;
  if (notes.status === "error") {
    return (
      <main className="grid min-h-dvh place-items-center px-4 text-center text-[14.5px]">
        <div>
          <p>{notes.error ?? "Couldn't load your notes."}</p>
          <button onClick={notes.retry} className="mt-3 font-medium underline decoration-hair decoration-2 underline-offset-4 hover:decoration-ink">
            Try again
          </button>
        </div>
      </main>
    );
  }

  const where = page ? pathOf(notes.notebooks, page.data.notebook).map((f) => f.data.name) : [];
  const saving = notes.save.kind === "saving";
  const saveText = notes.save.kind === "error" ? notes.save.message : SAVE_LABEL[notes.save.kind];

  return (
    <div className="flex h-dvh flex-col">
      <div className="grid min-h-0 flex-1 overflow-y-auto md:grid-cols-[272px_1fr] md:overflow-hidden">
        <Sidebar notes={notes} activeId={activeId} onOpen={open} onOpenSide={openSide} onExportPage={exportPage} />
        <main className="flex min-h-0 min-w-0 flex-col">
          <Workspace ws={ws} dispatch={dispatch} pages={pagesById} folders={notes.notebooks} onEdit={(id, patch) => notes.editPage(id, patch)} onNewPage={newPage} />
        </main>
      </div>

      <footer className="flex h-8 shrink-0 items-stretch overflow-hidden border-t border-hair bg-side font-mono text-[12px] whitespace-nowrap [&>*]:shrink-0 [&>.crumb]:shrink">
        <span role="status" aria-live="polite" title={saveText} className="flex w-10 items-center justify-center bg-ink text-paper">
          {saving ? <Dither className="size-4 [--px:2px]" /> : <Icon name={notes.save.kind === "saved" ? "check" : "alert"} />}
          <span className="sr-only">{saveText}</span>
        </span>
        {notes.save.kind === "error" && <span className="flex items-center px-2.5 text-ink">{notes.save.message}</span>}

        {page ? (
          <>
            <span className="crumb flex min-w-0 max-w-[48ch] items-center gap-1.5 px-2.5 text-muted" title={[...where, page.data.title || "Untitled"].join(" / ")}>
              <Icon name="file" />
              <span className="truncate">
                {where.map((n) => `${n} / `).join("")}
                <span className="text-ink">{page.data.title || "Untitled"}</span>
              </span>
            </span>
            <Readout icon="lines" label="Words">
              {wordCount(page.data.body).toLocaleString()}
            </Readout>
            <Cell icon="download" label="Export this page as markdown" onClick={() => exportPage(page)} />
            <Cell icon="trash" label="Delete this page" onClick={() => void removeActive()} />
          </>
        ) : (
          <>
            <Readout icon="folder" label="Folders">
              {notes.notebooks.length}
            </Readout>
            <Readout icon="file" label="Pages">
              {notes.pages.length}
            </Readout>
          </>
        )}

        <span className="!shrink min-w-0 flex-1" />

        {!me.user.recovery_key_set && <Cell icon="key" strong label="You have no recovery key. If you forget your password your notes are lost. Make one." onClick={onOpenSecurity} />}
        <Cell icon="archive" label="Export everything as one markdown file" onClick={exportAll} />
        <span className="flex items-center gap-2 px-2.5 text-muted" title={`${plan.name} plan: ${formatBytes(plan.storage_used_bytes)} of ${formatBytes(plan.storage_limit_bytes)}`}>
          <Icon name="disk" />
          <span className="w-16">
            <StorageBar used={plan.storage_used_bytes} limit={plan.storage_limit_bytes} segments={10} />
          </span>
          <span className="hidden text-ink sm:inline">{formatBytes(plan.storage_used_bytes)}</span>
        </span>
        <Cell
          icon="palette"
          label={`Theme: ${THEMES.find((t) => t.id === theme)?.label}`}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            cm.at(r.left, r.top, THEMES.map((t) => ({ label: t.label, checked: t.id === theme, onSelect: () => setTheme(t.id) })));
          }}
        />
        <Readout icon="user" label={me.user.email} className="hidden max-w-[28ch] xl:flex">
          <span className="truncate">{me.user.email}</span>
        </Readout>
        <Cell icon="shield" label="Security" onClick={onOpenSecurity} />
        <Cell icon="logout" label="Log out" onClick={onLogout} />
      </footer>
      {cm.menu}
    </div>
  );
}
