import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { continueList, indentList, link, wordCount, wrap, type Edit } from "../notes/editing";
import { Markdown, toggleTask } from "../notes/markdown";
import type { SaveState } from "../notes/store";
import type { Entry, Notebook, Page } from "../notes/types";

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

/** Apply an edit through the browser's own editing command so undo/redo keep working. */
function apply(el: HTMLTextAreaElement, e: Edit) {
  el.focus();
  el.setSelectionRange(e.from, e.to);
  if (!document.execCommand("insertText", false, e.insert)) {
    el.setRangeText(e.insert, e.from, e.to, "end");
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }
  el.setSelectionRange(e.selStart, e.selEnd);
}

export function Editor({
  page,
  notebooks,
  save,
  onChange,
  onDelete,
}: {
  page: Entry<Page>;
  notebooks: Entry<Notebook>[];
  save: SaveState;
  onChange: (patch: Partial<Pick<Page, "title" | "body" | "notebook">>) => void;
  onDelete: () => void;
}) {
  const [mode, setMode] = useState<"write" | "read">("write");
  const title = useRef<HTMLInputElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const { body } = page.data;

  useEffect(() => {
    if (!page.data.title && !page.data.body) title.current?.focus();
  }, [page.id]); // eslint-disable-line react-hooks/exhaustive-deps

  function run(make: (el: HTMLTextAreaElement) => Edit | null): boolean {
    const el = area.current;
    const edit = el && make(el);
    if (!el || !edit) return false;
    apply(el, edit);
    return true;
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    const mod = e.metaKey || e.ctrlKey;
    let handled = false;
    if (mod && e.key === "b") handled = run((el) => wrap(el.value, el.selectionStart, el.selectionEnd, "**"));
    else if (mod && e.key === "i") handled = run((el) => wrap(el.value, el.selectionStart, el.selectionEnd, "*"));
    else if (mod && e.key === "e") handled = run((el) => wrap(el.value, el.selectionStart, el.selectionEnd, "`"));
    else if (mod && e.key === "k") handled = run((el) => link(el.value, el.selectionStart, el.selectionEnd));
    else if (e.key === "Enter" && !e.shiftKey && !mod && !e.nativeEvent.isComposing && area.current?.selectionStart === area.current?.selectionEnd)
      handled = run((el) => continueList(el.value, el.selectionStart));
    else if (e.key === "Tab" && !mod) handled = run((el) => indentList(el.value, el.selectionStart, e.shiftKey));
    if (handled) e.preventDefault();
  }

  const button = (label: string, title: string, edit: (el: HTMLTextAreaElement) => Edit) => (
    <button
      type="button"
      title={title}
      aria-label={title}
      // keep the textarea's selection: don't let the button take focus on press
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => run(edit)}
      className="grid h-7 min-w-7 place-items-center px-1.5 font-mono text-[12.5px] hover:bg-hair"
    >
      {label}
    </button>
  );

  return (
    <article className="mx-auto max-w-[740px] px-6 py-8 sm:px-10 sm:py-12">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-[12.5px] text-muted">
        <span role="status" aria-live="polite" className={save.kind === "error" ? "text-ink" : ""}>
          {saveLabel(save)} <span className="px-1">·</span> {wordCount(body).toLocaleString()} words
        </span>
        <span className="flex items-center gap-4">
          <label className="flex items-center gap-1.5">
            <span>In</span>
            <select
              value={page.data.notebook}
              onChange={(e) => onChange({ notebook: e.target.value })}
              aria-label="Move to notebook"
              className="max-w-[160px] truncate border border-hair bg-paper px-1.5 py-1 text-ink"
            >
              {!notebooks.some((n) => n.id === page.data.notebook) && <option value={page.data.notebook}>Unfiled</option>}
              {notebooks.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.data.name}
                </option>
              ))}
            </select>
          </label>
          <button onClick={onDelete} className="underline decoration-hair decoration-2 underline-offset-4 hover:text-ink hover:decoration-ink">
            Delete page
          </button>
        </span>
      </div>

      <input
        ref={title}
        aria-label="Page title"
        value={page.data.title}
        onChange={(e) => onChange({ title: e.target.value })}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            area.current?.focus();
          }
        }}
        placeholder="Untitled"
        className="w-full bg-transparent text-[32px] leading-tight font-semibold tracking-[-0.025em] outline-none placeholder:text-muted/50"
      />

      <div className="mt-4 flex items-center justify-between border-y border-hair py-1">
        <div role="toolbar" aria-label="Formatting" className="flex items-center">
          {mode === "write" && (
            <>
              {button("B", "Bold (Ctrl/⌘ B)", (el) => wrap(el.value, el.selectionStart, el.selectionEnd, "**"))}
              {button("I", "Italic (Ctrl/⌘ I)", (el) => wrap(el.value, el.selectionStart, el.selectionEnd, "*"))}
              {button("<>", "Code (Ctrl/⌘ E)", (el) => wrap(el.value, el.selectionStart, el.selectionEnd, "`"))}
              {button("Link", "Link (Ctrl/⌘ K)", (el) => link(el.value, el.selectionStart, el.selectionEnd))}
            </>
          )}
        </div>
        <div role="tablist" aria-label="View" className="flex">
          {(["write", "read"] as const).map((m) => (
            <button
              key={m}
              role="tab"
              aria-selected={mode === m}
              onClick={() => setMode(m)}
              className={`h-7 px-3 text-[12.5px] capitalize ${mode === m ? "bg-ink text-paper" : "hover:bg-hair"}`}
            >
              {m}
            </button>
          ))}
        </div>
      </div>

      {mode === "write" ? (
        <textarea
          ref={area}
          aria-label="Page text"
          value={body}
          onChange={(e) => onChange({ body: e.target.value })}
          onKeyDown={onKeyDown}
          placeholder="Start writing…  Markdown works: # heading, **bold**, - list, - [ ] task"
          className="mt-5 min-h-[60dvh] w-full resize-none bg-transparent text-[16.5px] leading-[1.7] outline-none placeholder:text-muted/50"
        />
      ) : (
        <div className="mt-3 min-h-[60dvh] text-[16.5px] leading-[1.7]">
          {body.trim() ? (
            <Markdown source={body} onToggleTask={(line) => onChange({ body: toggleTask(body, line) })} />
          ) : (
            <p className="mt-4 text-muted">Nothing here yet. Switch to Write.</p>
          )}
        </div>
      )}
    </article>
  );
}
