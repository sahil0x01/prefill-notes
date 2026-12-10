import { EditorContent, useEditor, type Editor as TipTap } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { Placeholder } from "@tiptap/extensions";
import { useEffect, useRef } from "react";
import type { Entry, Page } from "../notes/types";

type Tool = { label: string; title: string; run: (e: TipTap) => void; active?: (e: TipTap) => boolean; can?: (e: TipTap) => boolean };

function setLink(e: TipTap) {
  const previous = e.getAttributes("link").href as string | undefined;
  const url = prompt("Link address (https://…)", previous ?? "https://");
  if (url === null) return;
  if (!url.trim() || url.trim() === "https://") e.chain().focus().extendMarkRange("link").unsetLink().run();
  else e.chain().focus().extendMarkRange("link").setLink({ href: url.trim() }).run();
}

const TOOLS: (Tool | "sep")[] = [
  { label: "H1", title: "Heading 1", run: (e) => e.chain().focus().toggleHeading({ level: 1 }).run(), active: (e) => e.isActive("heading", { level: 1 }) },
  { label: "H2", title: "Heading 2", run: (e) => e.chain().focus().toggleHeading({ level: 2 }).run(), active: (e) => e.isActive("heading", { level: 2 }) },
  { label: "H3", title: "Heading 3", run: (e) => e.chain().focus().toggleHeading({ level: 3 }).run(), active: (e) => e.isActive("heading", { level: 3 }) },
  "sep",
  { label: "B", title: "Bold (Ctrl/⌘ B)", run: (e) => e.chain().focus().toggleBold().run(), active: (e) => e.isActive("bold") },
  { label: "I", title: "Italic (Ctrl/⌘ I)", run: (e) => e.chain().focus().toggleItalic().run(), active: (e) => e.isActive("italic") },
  { label: "S", title: "Strikethrough", run: (e) => e.chain().focus().toggleStrike().run(), active: (e) => e.isActive("strike") },
  { label: "<>", title: "Code (Ctrl/⌘ E)", run: (e) => e.chain().focus().toggleCode().run(), active: (e) => e.isActive("code") },
  { label: "Link", title: "Link (Ctrl/⌘ K)", run: setLink, active: (e) => e.isActive("link") },
  "sep",
  { label: "• List", title: "Bullet list", run: (e) => e.chain().focus().toggleBulletList().run(), active: (e) => e.isActive("bulletList") },
  { label: "1. List", title: "Numbered list", run: (e) => e.chain().focus().toggleOrderedList().run(), active: (e) => e.isActive("orderedList") },
  { label: "☐ Tasks", title: "Task list", run: (e) => e.chain().focus().toggleTaskList().run(), active: (e) => e.isActive("taskList") },
  "sep",
  { label: "❝", title: "Quote", run: (e) => e.chain().focus().toggleBlockquote().run(), active: (e) => e.isActive("blockquote") },
  { label: "{ }", title: "Code block", run: (e) => e.chain().focus().toggleCodeBlock().run(), active: (e) => e.isActive("codeBlock") },
  { label: "—", title: "Divider", run: (e) => e.chain().focus().setHorizontalRule().run() },
  "sep",
  { label: "↶", title: "Undo (Ctrl/⌘ Z)", run: (e) => e.chain().focus().undo().run(), can: (e) => e.can().undo() },
  { label: "↷", title: "Redo (Ctrl/⌘ Shift Z)", run: (e) => e.chain().focus().redo().run(), can: (e) => e.can().redo() },
];

export function Editor({ page, onChange }: { page: Entry<Page>; onChange: (patch: Partial<Pick<Page, "title" | "body">>) => void }) {
  const title = useRef<HTMLInputElement>(null);
  const { body } = page.data;
  /** The markdown we last handed up, so we can tell our own edits from ones that arrive from elsewhere. */
  const emitted = useRef(body);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        // Only these schemes become live links; anything else (javascript:, data:) is refused.
        link: { openOnClick: false, autolink: true, protocols: ["http", "https", "mailto"], HTMLAttributes: { rel: "noopener noreferrer nofollow", target: "_blank" } },
      }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Placeholder.configure({ placeholder: "Start writing…  Type # for a heading, - for a list, [ ] for a task." }),
      Markdown,
    ],
    content: body,
    contentType: "markdown",
    shouldRerenderOnTransaction: true,
    editorProps: {
      attributes: { "aria-label": "Page text", role: "textbox", "aria-multiline": "true", class: "page-body" },
    },
    onUpdate: ({ editor }) => {
      const md = editor.getMarkdown();
      emitted.current = md;
      onChangeRef.current({ body: md });
    },
  });

  // A change that came from another device (not from us) replaces the document.
  useEffect(() => {
    if (!editor || body === emitted.current) return;
    emitted.current = body;
    editor.commands.setContent(body, { contentType: "markdown", emitUpdate: false });
  }, [body, editor]);

  useEffect(() => {
    if (!page.data.title && !page.data.body) title.current?.focus();
  }, [page.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!editor) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k" && editor.isFocused) {
        e.preventDefault();
        setLink(editor);
      }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [editor]);

  return (
    <article className="mx-auto max-w-[780px] px-6 pt-8 pb-16 sm:px-10 sm:pt-12">
      <input
        ref={title}
        aria-label="Page title"
        value={page.data.title}
        onChange={(e) => onChange({ title: e.target.value })}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            editor?.chain().focus("start").run();
          }
        }}
        placeholder="Untitled"
        className="w-full bg-transparent text-[32px] leading-tight font-semibold tracking-[-0.025em] outline-none placeholder:text-muted/50"
      />

      <div role="toolbar" aria-label="Formatting" className="sticky top-0 z-10 -mx-1 mt-4 flex flex-wrap items-center gap-px border-y border-hair bg-paper/95 px-1 py-1 backdrop-blur">
        {editor &&
          TOOLS.map((t, i) =>
            t === "sep" ? (
              <span key={i} aria-hidden className="mx-1 h-4 w-px bg-hair" />
            ) : (
              <button
                key={t.title}
                type="button"
                title={t.title}
                aria-label={t.title}
                aria-pressed={t.active ? t.active(editor) : undefined}
                disabled={t.can ? !t.can(editor) : false}
                // keep the editor's selection: don't let the button take focus on press
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => t.run(editor)}
                className={`grid h-7 min-w-7 place-items-center px-1.5 text-[12.5px] disabled:opacity-30 ${
                  t.active?.(editor) ? "bg-ink text-paper" : "hover:bg-hair"
                } ${t.label === "B" ? "font-bold" : t.label === "I" ? "italic" : t.label === "S" ? "line-through" : ""}`}
              >
                {t.label}
              </button>
            ),
          )}
      </div>

      <EditorContent editor={editor} className="mt-4 min-h-[60dvh]" />
    </article>
  );
}
