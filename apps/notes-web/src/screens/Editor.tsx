import { EditorContent, useEditor, type Editor as TipTap } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { Placeholder } from "@tiptap/extensions";
import { useEffect, useRef } from "react";
import { SlashCommand } from "./slash";
import type { Entry, Page } from "../notes/types";

function setLink(e: TipTap) {
  const previous = e.getAttributes("link").href as string | undefined;
  const url = prompt("Link address (https://…)", previous ?? "https://");
  if (url === null) return;
  if (!url.trim() || url.trim() === "https://") e.chain().focus().extendMarkRange("link").unsetLink().run();
  else e.chain().focus().extendMarkRange("link").setLink({ href: url.trim() }).run();
}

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
      Placeholder.configure({ placeholder: "Write, or press / for commands" }),
      SlashCommand,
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

  const placed = useRef(false);
  useEffect(() => {
    if (placed.current || !editor) return;
    placed.current = true;
    if (!page.data.title) title.current?.focus();
    else if (!page.data.body) editor.commands.focus("start");
  }, [editor]); // eslint-disable-line react-hooks/exhaustive-deps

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

      <EditorContent editor={editor} className="mt-5 min-h-[60dvh]" />
    </article>
  );
}
