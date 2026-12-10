import { useMemo, useState } from "react";
import { THEMES, setTheme, useTheme, type ThemeId } from "../theme";
import type { Me } from "../api";
import { useNotes, type SaveState } from "../notes/store";
import type { Entry, Notebook, Page } from "../notes/types";
import { Dither, Loading, Logo } from "../ui";
import { plainText, download, fileName, wordCount } from "../notes/text";
import { Editor } from "./Editor";

const MB = 1024 * 1024;

function formatBytes(n: number): string {
  if (n >= 1024 * MB) return `${+(n / (1024 * MB)).toFixed(1)} GB`;
  if (n >= MB) return `${+(n / MB).toFixed(1)} MB`;
  if (n >= 1024) return `${Math.round(n / 1024)} KB`;
  return `${n} B`;
}

/** Storage as a segmented pixel bar. */
function StorageBar({ used, limit, segments = 20 }: { used: number; limit: number; segments?: number }) {
  const SEGMENTS = segments;
  const filled = used <= 0 ? 0 : Math.max(1, Math.round((used / limit) * SEGMENTS));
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
      {Array.from({ length: SEGMENTS }, (_, i) => (
        <span key={i} className={`h-2 flex-1 ${i < filled ? "bg-ink" : "bg-hair"}`} />
      ))}
    </div>
  );
}

const SAVE_WORD: Record<SaveState["kind"], string> = { saved: "SAVED", saving: "SAVING", offline: "OFFLINE", error: "ERROR" };

/** One clickable cell of the status bar. */
function Cell({ onClick, children, title }: { onClick: () => void; children: React.ReactNode; title?: string }) {
  return (
    <button onClick={onClick} title={title} className="flex h-full items-center px-2.5 hover:bg-ink hover:text-paper">
      {children}
    </button>
  );
}

/** A quiet, non-clickable cell. */
function Info({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <span className={`flex h-full items-center px-2.5 text-muted ${className}`}>{children}</span>;
}

/** Each notebook gets a dither pattern for a cover swatch. */
const COVERS = ["dither-25", "dither-50", "dither-12", "dither-lines", "dither-diag", ""];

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
  const [selected, setSelected] = useState<string | null>(null);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [naming, setNaming] = useState(false);
  const [query, setQuery] = useState("");
  /** The page being dragged, and the notebook it is currently over. */
  const [drag, setDrag] = useState<{ id: string; from: string } | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const { plan } = me;
  const theme = useTheme();

  const pagesByNotebook = useMemo(() => {
    const map = new Map<string, Entry<Page>[]>();
    for (const p of notes.pages) map.set(p.data.notebook, [...(map.get(p.data.notebook) ?? []), p]);
    for (const list of map.values()) list.sort((a, b) => a.data.created - b.data.created);
    return map;
  }, [notes.pages]);

  const notebookIds = new Set(notes.notebooks.map((n) => n.id));
  const orphans = notes.pages.filter((p) => !notebookIds.has(p.data.notebook));
  const page = notes.pages.find((p) => p.id === selected) ?? null;

  // Search runs here, on the decrypted notes in memory. Nothing about it leaves the browser.
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return null;
    const names = new Map(notes.notebooks.map((n) => [n.id, n.data.name]));
    return notes.pages
      .map((p) => {
        const inTitle = p.data.title.toLowerCase().includes(q);
        const text = plainText(p.data.body);
        const at = text.toLowerCase().indexOf(q);
        if (!inTitle && at === -1) return null;
        const from = Math.max(0, at - 30);
        const snippet = at === -1 ? "" : (from > 0 ? "…" : "") + text.slice(from, at + q.length + 50);
        return { page: p, snippet, notebook: names.get(p.data.notebook) ?? "Unfiled", rank: inTitle ? 0 : 1 };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null)
      .sort((a, b) => a.rank - b.rank || b.page.data.updated - a.page.data.updated);
  }, [query, notes.pages, notes.notebooks]);

  function addNotebook(name: string) {
    const id = notes.createNotebook(name.trim() || "Untitled notebook");
    setOpen((o) => new Set(o).add(id));
    setSelected(notes.createPage(id));
    setNaming(false);
  }

  function dropOn(notebook: string) {
    if (drag && drag.from !== notebook) {
      notes.editPage(drag.id, { notebook });
      setOpen((o) => new Set(o).add(notebook));
    }
    setDrag(null);
    setOver(null);
  }

  function addPage(notebook: string) {
    setOpen((o) => new Set(o).add(notebook));
    setSelected(notes.createPage(notebook));
  }

  async function removeNotebook(nb: Entry<Notebook>) {
    const pages = pagesByNotebook.get(nb.id) ?? [];
    const what = pages.length ? `“${nb.data.name}” and its ${pages.length} page${pages.length === 1 ? "" : "s"}` : `“${nb.data.name}”`;
    if (!confirm(`Delete ${what}? This can't be undone.`)) return;
    if (page && page.data.notebook === nb.id) setSelected(null);
    await notes.remove([...pages.map((p) => p.id), nb.id]);
  }

  /** Everything as one markdown file, grouped by notebook. Built in the browser; nothing is uploaded. */
  function exportAll() {
    const out: string[] = [];
    for (const nb of notes.notebooks) {
      out.push(`# ${nb.data.name}\n`);
      for (const p of pagesByNotebook.get(nb.id) ?? []) out.push(`## ${p.data.title || "Untitled"}\n\n${p.data.body}\n`);
    }
    if (orphans.length) {
      out.push("# Unfiled\n");
      for (const p of orphans) out.push(`## ${p.data.title || "Untitled"}\n\n${p.data.body}\n`);
    }
    download(`${fileName("prefill Notes export")}.md`, out.join("\n"));
  }

  async function removePage(p: Entry<Page>) {
    if (!confirm(`Delete “${p.data.title || "Untitled"}”? This can't be undone.`)) return;
    setSelected(null);
    await notes.remove([p.id]);
  }

  if (notes.status === "loading") {
    return <Loading label="Decrypting your notes" />;
  }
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

  return (
    <div className="flex h-dvh flex-col">
     <div className="grid min-h-0 flex-1 overflow-y-auto md:grid-cols-[272px_1fr] md:overflow-hidden">
      <aside className="flex max-h-[45dvh] flex-col border-b border-hair bg-side md:max-h-none md:min-h-0 md:border-r md:border-b-0">
        <div className="flex h-14 shrink-0 items-center px-4">
          <Logo />
        </div>

        <div className="shrink-0 px-4 pb-2">
          <input
            type="search"
            aria-label="Search your notes"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && setQuery("")}
            placeholder="Search"
            className="h-8 w-full border border-hair bg-paper px-2.5 text-[13.5px] outline-none placeholder:text-muted focus:border-ink"
          />
        </div>

        {results && (
          <nav aria-label="Search results" className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
            <p className="px-2 py-1 text-[12px] text-muted">
              {results.length} result{results.length === 1 ? "" : "s"}
            </p>
            <ul>
              {results.map(({ page: p, snippet, notebook }) => (
                <li key={p.id}>
                  <button
                    onClick={() => {
                      setSelected(p.id);
                      setQuery("");
                    }}
                    className="block w-full px-2 py-1.5 text-left hover:bg-hair/40"
                  >
                    <span className="block truncate text-[13.5px] font-medium">{p.data.title || "Untitled"}</span>
                    <span className="block truncate text-[12px] text-muted">{snippet || notebook}</span>
                  </button>
                </li>
              ))}
            </ul>
          </nav>
        )}

        <nav aria-label="Notebooks" hidden={!!results} className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
          <div className="mb-1 flex items-center justify-between px-2 pt-1 text-[12px] text-muted">
            <span>Notebooks</span>
            <button onClick={() => setNaming(true)} className="font-medium text-ink underline decoration-hair decoration-2 underline-offset-4 hover:decoration-ink">
              New
            </button>
          </div>

          {naming && <NameInput onSubmit={addNotebook} onCancel={() => setNaming(false)} />}

          {notes.notebooks.length === 0 && !naming && (
            <p className="px-2 py-3 text-[13px] leading-[1.5] text-muted">No notebooks yet. Make one to start writing.</p>
          )}

          <ul>
            {notes.notebooks.map((nb) => {
              const pages = pagesByNotebook.get(nb.id) ?? [];
              const isOpen = open.has(nb.id);
              return (
                <li
                  key={nb.id}
                  onDragOver={(e) => {
                    if (!drag || drag.from === nb.id) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                    setOver(nb.id);
                  }}
                  onDragLeave={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver((o) => (o === nb.id ? null : o));
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    dropOn(nb.id);
                  }}
                  className={over === nb.id ? "bg-hair/70 outline-2 -outline-offset-2 outline-ink outline-dashed" : ""}
                >
                  <div className="group flex items-center gap-1 pr-1 hover:bg-hair/40">
                    <button
                      aria-expanded={isOpen}
                      onClick={() =>
                        setOpen((o) => {
                          const next = new Set(o);
                          if (!next.delete(nb.id)) next.add(nb.id);
                          return next;
                        })
                      }
                      className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-left text-[13.5px]"
                    >
                      <span aria-hidden className={`size-3.5 shrink-0 border border-ink ${COVERS[nb.data.cover % COVERS.length]}`} />
                      <span className="truncate font-medium">{nb.data.name}</span>
                      <span className="ml-auto font-mono text-[11px] text-muted">{pages.length}</span>
                    </button>
                    <span className="flex opacity-0 transition-opacity duration-100 group-focus-within:opacity-100 group-hover:opacity-100">
                      <IconButton label={`New page in ${nb.data.name}`} onClick={() => addPage(nb.id)}>
                        +
                      </IconButton>
                      <IconButton
                        label={`Rename ${nb.data.name}`}
                        onClick={() => {
                          const name = prompt("Rename notebook", nb.data.name)?.trim();
                          if (name) notes.renameNotebook(nb.id, name);
                        }}
                      >
                        ✎
                      </IconButton>
                      <IconButton label={`Delete ${nb.data.name}`} onClick={() => removeNotebook(nb)}>
                        ×
                      </IconButton>
                    </span>
                  </div>
                  {isOpen && (
                    <ul className="mb-1 ml-[22px] border-l border-hair">
                      {pages.length === 0 && <li className="px-3 py-1 text-[12.5px] text-muted">Empty</li>}
                      {pages.map((p) => (
                        <PageRow key={p.id} page={p} active={p.id === selected} dragging={drag?.id === p.id} onSelect={() => setSelected(p.id)} onDragStart={() => setDrag({ id: p.id, from: nb.id })} onDragEnd={() => { setDrag(null); setOver(null); }} />
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>

          {orphans.length > 0 && (
            <div className="mt-2">
              <p className="px-2 pb-1 text-[12px] text-muted">Unfiled</p>
              <ul className="ml-[22px] border-l border-hair">
                {orphans.map((p) => (
                  <PageRow key={p.id} page={p} active={p.id === selected} dragging={drag?.id === p.id} onSelect={() => setSelected(p.id)} onDragStart={() => setDrag({ id: p.id, from: p.data.notebook })} onDragEnd={() => { setDrag(null); setOver(null); }} />
                ))}
              </ul>
            </div>
          )}
        </nav>

      </aside>

      <main className="min-w-0 md:min-h-0 md:overflow-y-auto">
        {page ? (
          <Editor key={page.id} page={page} onChange={(patch) => notes.editPage(page.id, patch)} />
        ) : (
          <div className="grid min-h-[50dvh] place-items-center px-6 text-center md:h-full">
            <div className="max-w-[360px]">
              <p className="text-[20px] font-semibold tracking-tight">{notes.notebooks.length ? "Pick a page" : "Make your first notebook"}</p>
              <p className="mt-2 text-[14.5px] leading-[1.6] text-muted">
                {notes.notebooks.length
                  ? "Choose one from the sidebar, or add a page to a notebook."
                  : "Everything you write is encrypted in this browser before it's saved. The server only ever holds noise."}
              </p>
              {notes.notebooks.length === 0 && (
                <button onClick={() => setNaming(true)} className="mt-5 text-[14px] font-medium underline decoration-ink decoration-2 underline-offset-4">
                  New notebook
                </button>
              )}
            </div>
          </div>
        )}
      </main>
     </div>

      <footer className="flex h-8 shrink-0 items-stretch overflow-hidden border-t border-hair bg-side font-mono text-[12px] whitespace-nowrap [&>*]:shrink-0 [&>.crumb]:shrink">
        <span
          role="status"
          aria-live="polite"
          title="Everything is encrypted in this browser before it is saved"
          className="flex items-center bg-ink px-3 font-semibold tracking-wide text-paper"
        >
          {notes.save.kind === "saving" && <Dither className="mr-2 size-3 [--px:1.5px]" />}
          {SAVE_WORD[notes.save.kind]}
        </span>
        {notes.save.kind === "error" && <Info className="text-ink">{notes.save.message}</Info>}

        {page ? (
          <>
            <Info className="crumb min-w-0 max-w-[44ch]">
              <span className="truncate">
                {notes.notebooks.find((n) => n.id === page.data.notebook)?.data.name ?? "Unfiled"} › <span className="text-ink">{page.data.title || "Untitled"}</span>
              </span>
            </Info>
            <Info>{wordCount(page.data.body).toLocaleString()} words</Info>
            <Cell onClick={() => download(`${fileName(page.data.title)}.md`, `# ${page.data.title || "Untitled"}\n\n${page.data.body}\n`)} title="Download this page as markdown">
              export page
            </Cell>
            <Cell onClick={() => removePage(page)}>delete</Cell>
          </>
        ) : (
          <Info>
            {notes.notebooks.length} notebook{notes.notebooks.length === 1 ? "" : "s"} · {notes.pages.length} page{notes.pages.length === 1 ? "" : "s"}
          </Info>
        )}

        <span className="!shrink min-w-0 flex-1" />

        {!me.user.recovery_key_set && (
          <Cell onClick={onOpenSecurity} title="Without a recovery key, a forgotten password means lost notes">
            <span className="font-semibold text-ink">no recovery key ▸ make one</span>
          </Cell>
        )}
        <Cell onClick={exportAll} title="Download everything as one markdown file">
          export all
        </Cell>
        <span className="flex h-full items-center gap-2 px-2.5 text-muted" title={`${plan.name} plan`}>
          <span>{plan.name.toLowerCase()}</span>
          <span className="w-16">
            <StorageBar used={plan.storage_used_bytes} limit={plan.storage_limit_bytes} segments={10} />
          </span>
          <span className="text-ink">
            {formatBytes(plan.storage_used_bytes)} / {formatBytes(plan.storage_limit_bytes)}
          </span>
        </span>
        <label className="flex items-center gap-1.5 px-2.5 text-muted">
          <span>theme</span>
          <select
            value={theme}
            onChange={(e) => setTheme(e.target.value as ThemeId)}
            aria-label="Theme"
            className="cursor-pointer bg-transparent text-ink outline-none"
          >
            {THEMES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
        <Info className="hidden max-w-[28ch] truncate xl:flex">{me.user.email}</Info>
        <Cell onClick={onOpenSecurity}>security</Cell>
        <Cell onClick={onLogout}>log out</Cell>
      </footer>
    </div>
  );
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: string }) {
  return (
    <button aria-label={label} title={label} onClick={onClick} className="grid size-6 place-items-center text-[14px] text-muted hover:bg-hair hover:text-ink">
      {children}
    </button>
  );
}

function PageRow({
  page,
  active,
  dragging,
  onSelect,
  onDragStart,
  onDragEnd,
}: {
  page: Entry<Page>;
  active: boolean;
  dragging: boolean;
  onSelect: () => void;
  onDragStart: () => void;
  onDragEnd: () => void;
}) {
  return (
    <li>
      <button
        onClick={onSelect}
        draggable
        onDragStart={(e) => {
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", page.data.title || "Untitled"); // Firefox needs some data to start a drag
          onDragStart();
        }}
        onDragEnd={onDragEnd}
        title="Drag onto a notebook to move this page"
        aria-current={active ? "page" : undefined}
        className={`block w-full cursor-grab truncate px-3 py-1.5 text-left text-[13.5px] active:cursor-grabbing ${dragging ? "opacity-40" : ""} ${active ? "bg-ink text-paper" : "hover:bg-hair/40"}`}
      >
        {page.data.title || <span className={active ? "text-paper/60" : "text-muted"}>Untitled</span>}
      </button>
    </li>
  );
}

function NameInput({ onSubmit, onCancel }: { onSubmit: (name: string) => void; onCancel: () => void }) {
  const [name, setName] = useState("");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(name);
      }}
      className="mb-2 px-2"
    >
      <div className="notch-sm bg-ink p-[1px]">
        <input
          autoFocus
          aria-label="Notebook name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && onCancel()}
          onBlur={() => !name && onCancel()}
          placeholder="Notebook name"
          className="notch-sm h-8 w-full bg-paper px-2.5 text-[13.5px] outline-none"
        />
      </div>
    </form>
  );
}
