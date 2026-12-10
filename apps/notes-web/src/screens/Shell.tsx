import { useEffect, useMemo, useRef, useState } from "react";
import type { Me } from "../api";
import { useNotes, type SaveState } from "../notes/store";
import type { Entry, Notebook, Page } from "../notes/types";
import { Logo } from "../ui";

const MB = 1024 * 1024;

function formatBytes(n: number): string {
  if (n >= 1024 * MB) return `${+(n / (1024 * MB)).toFixed(1)} GB`;
  if (n >= MB) return `${+(n / MB).toFixed(1)} MB`;
  if (n >= 1024) return `${Math.round(n / 1024)} KB`;
  return `${n} B`;
}

/** Storage as a segmented pixel bar. */
function StorageBar({ used, limit }: { used: number; limit: number }) {
  const SEGMENTS = 20;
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

/** Each notebook gets a dither pattern for a cover swatch. */
const COVERS = ["dither-25", "dither-50", "dither-12", "dither-lines", "dither-diag", ""];

function saveLabel(s: SaveState): string {
  switch (s.kind) {
    case "saved":
      return "Saved · encrypted on this device";
    case "saving":
      return "Saving…";
    case "offline":
      return "Offline · will retry";
    case "error":
      return s.message;
  }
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
  const [selected, setSelected] = useState<string | null>(null);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [naming, setNaming] = useState(false);
  const { plan } = me;

  const pagesByNotebook = useMemo(() => {
    const map = new Map<string, Entry<Page>[]>();
    for (const p of notes.pages) map.set(p.data.notebook, [...(map.get(p.data.notebook) ?? []), p]);
    for (const list of map.values()) list.sort((a, b) => a.data.created - b.data.created);
    return map;
  }, [notes.pages]);

  const notebookIds = new Set(notes.notebooks.map((n) => n.id));
  const orphans = notes.pages.filter((p) => !notebookIds.has(p.data.notebook));
  const page = notes.pages.find((p) => p.id === selected) ?? null;

  function addNotebook(name: string) {
    const id = notes.createNotebook(name.trim() || "Untitled notebook");
    setOpen((o) => new Set(o).add(id));
    setSelected(notes.createPage(id));
    setNaming(false);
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

  async function removePage(p: Entry<Page>) {
    if (!confirm(`Delete “${p.data.title || "Untitled"}”? This can't be undone.`)) return;
    setSelected(null);
    await notes.remove([p.id]);
  }

  if (notes.status === "loading") {
    return <main className="grid min-h-dvh place-items-center text-[14px] text-muted">Decrypting your notes…</main>;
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
    <div className="grid min-h-dvh md:grid-cols-[272px_1fr]">
      <aside className="flex flex-col border-b border-hair bg-side md:sticky md:top-0 md:h-dvh md:border-r md:border-b-0">
        <div className="flex h-14 shrink-0 items-center px-4">
          <Logo />
        </div>

        <nav aria-label="Notebooks" className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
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
                <li key={nb.id}>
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
                        <PageRow key={p.id} page={p} active={p.id === selected} onSelect={() => setSelected(p.id)} />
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
                  <PageRow key={p.id} page={p} active={p.id === selected} onSelect={() => setSelected(p.id)} />
                ))}
              </ul>
            </div>
          )}
        </nav>

        <div className="shrink-0 border-t border-hair px-4 py-3">
          <div className="flex items-baseline justify-between text-[12px]">
            <span className="font-medium">{plan.name} plan</span>
            <span className="font-mono text-muted">
              {formatBytes(plan.storage_used_bytes)} / {formatBytes(plan.storage_limit_bytes)}
            </span>
          </div>
          <div className="mt-2">
            <StorageBar used={plan.storage_used_bytes} limit={plan.storage_limit_bytes} />
          </div>
          {!me.user.recovery_key_set && (
            <button onClick={onOpenSecurity} className="mt-3 block text-left text-[12.5px] leading-[1.45] underline decoration-ink decoration-2 underline-offset-4">
              You have no recovery key. Make one.
            </button>
          )}
          <div className="mt-3 flex items-center justify-between text-[12.5px]">
            <span className="min-w-0 truncate text-muted" title={me.user.email}>
              {me.user.email}
            </span>
            <span className="flex shrink-0 gap-3 pl-3">
              <button onClick={onOpenSecurity} className="font-medium underline decoration-hair decoration-2 underline-offset-4 hover:decoration-ink">
                Security
              </button>
              <button onClick={onLogout} className="font-medium underline decoration-hair decoration-2 underline-offset-4 hover:decoration-ink">
                Log out
              </button>
            </span>
          </div>
        </div>
      </aside>

      <main className="min-w-0">
        {page ? (
          <Editor key={page.id} page={page} save={notes.save} onChange={(patch) => notes.editPage(page.id, patch)} onDelete={() => removePage(page)} />
        ) : (
          <div className="grid min-h-[50dvh] place-items-center px-6 text-center md:min-h-dvh">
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
  );
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: string }) {
  return (
    <button aria-label={label} title={label} onClick={onClick} className="grid size-6 place-items-center text-[14px] text-muted hover:bg-hair hover:text-ink">
      {children}
    </button>
  );
}

function PageRow({ page, active, onSelect }: { page: Entry<Page>; active: boolean; onSelect: () => void }) {
  return (
    <li>
      <button
        onClick={onSelect}
        aria-current={active ? "page" : undefined}
        className={`block w-full truncate px-3 py-1.5 text-left text-[13.5px] ${active ? "bg-ink text-paper" : "hover:bg-hair/40"}`}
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

function Editor({
  page,
  save,
  onChange,
  onDelete,
}: {
  page: Entry<Page>;
  save: SaveState;
  onChange: (patch: Partial<Pick<Page, "title" | "body">>) => void;
  onDelete: () => void;
}) {
  const title = useRef<HTMLInputElement>(null);
  useEffect(() => {
    // A brand-new page starts at the title.
    if (!page.data.title && !page.data.body) title.current?.focus();
  }, [page.id]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <article className="mx-auto max-w-[740px] px-6 py-8 sm:px-10 sm:py-12">
      <div className="mb-6 flex items-center justify-between gap-4 text-[12.5px] text-muted">
        <span role="status" aria-live="polite" className={save.kind === "error" ? "text-ink" : ""}>
          {saveLabel(save)}
        </span>
        <button onClick={onDelete} className="underline decoration-hair decoration-2 underline-offset-4 hover:text-ink hover:decoration-ink">
          Delete page
        </button>
      </div>
      <input
        ref={title}
        aria-label="Page title"
        value={page.data.title}
        onChange={(e) => onChange({ title: e.target.value })}
        placeholder="Untitled"
        className="w-full bg-transparent text-[32px] leading-tight font-semibold tracking-[-0.025em] outline-none placeholder:text-muted/50"
      />
      <textarea
        aria-label="Page text"
        value={page.data.body}
        onChange={(e) => onChange({ body: e.target.value })}
        placeholder="Start writing…"
        className="mt-5 min-h-[60dvh] w-full resize-none bg-transparent text-[16.5px] leading-[1.7] outline-none placeholder:text-muted/50"
      />
    </article>
  );
}
