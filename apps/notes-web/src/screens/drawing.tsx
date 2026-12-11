import { Node, ReactNodeViewRenderer, NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { createContext, useContext, useMemo } from "react";
import { Icon } from "../icons";
import { parse, toSvg } from "../notes/draw";
import type { Entry, FileRec, Page, Picture } from "../notes/types";

/** What an embedded drawing needs from the app: the drawings, and a way to open one. */
export type DrawingsApi = {
  pages: Map<string, Entry<Page>>;
  images: Map<string, Entry<Picture>>;
  files: Map<string, Entry<FileRec>>;
  /** Store a dropped file; null when it is empty or too big. */
  addFile: (f: File) => Promise<string | null>;
  /** Open a stored PDF in the reader. */
  openPdf: (fileId: string) => void;
  open: (id: string) => void;
};
export const DrawingsCtx = createContext<DrawingsApi | null>(null);

const SYNTAX = /^::drawing\[([0-9a-fA-F-]{8,64})(?: h=(\d{2,4}))?\][ \t]*(?:\n|$)/;
const MIN_H = 120;
const MAX_H = 1200;

function View({ node, selected, deleteNode, updateAttributes }: NodeViewProps) {
  const api = useContext(DrawingsCtx);
  const id = node.attrs.id as string;
  const page = api?.pages.get(id);
  const doc = page && page.data.kind === "canvas" ? page.data.body : null;
  const svg = useMemo(() => (doc === null ? "" : toSvg(parse(doc), 16, (b) => api?.images.get(b)?.data.data)), [doc, api?.images]);
  const height = (node.attrs.h as number | null) ?? 480;
  const empty = doc !== null && parse(doc).els.length === 0;
  return (
    <NodeViewWrapper className="my-4" data-drawing={id}>
      <figure
        contentEditable={false}
        className={`m-0 border bg-paper ${selected ? "border-ink" : "border-hair"}`}
        style={selected ? { outline: "1px dashed var(--color-ink)", outlineOffset: 3 } : undefined}
      >
        <div className="flex h-8 items-center gap-2 border-b border-hair px-2.5 font-mono text-[12px] text-muted">
          <Icon name="canvas" />
          <span className="min-w-0 flex-1 truncate">{page ? page.data.title || "Untitled drawing" : "Missing drawing"}</span>
          {page && (
            <button type="button" onClick={() => api?.open(id)} className="px-1.5 hover:bg-ink hover:text-paper" title="Open the drawing">
              Open
            </button>
          )}
          <button type="button" aria-label="Remove from page" title="Remove from this page (the drawing is kept)" onClick={deleteNode} className="grid size-6 place-items-center hover:bg-ink hover:text-paper">
            <Icon name="x" />
          </button>
        </div>
        {page && doc !== null ? (
          <button type="button" onClick={() => api?.open(id)} aria-label={`Open ${page.data.title || "drawing"}`} className="drawing-embed block w-full cursor-pointer overflow-hidden p-3 text-left" style={{ maxHeight: height }}>
            {empty ? <span className="grid h-24 place-items-center font-mono text-[12px] text-muted">Empty drawing</span> : <span dangerouslySetInnerHTML={{ __html: svg }} />}
          </button>
        ) : (
          <p className="m-0 grid h-20 place-items-center font-mono text-[12px] text-muted">This drawing was deleted or isn't here yet.</p>
        )}
        {page && doc !== null && !empty && (
          <div
            role="separator"
            aria-orientation="horizontal"
            aria-label="Resize the drawing preview"
            aria-valuenow={height}
            aria-valuemin={MIN_H}
            aria-valuemax={MAX_H}
            tabIndex={0}
            title="Drag to resize"
            className="h-2 cursor-ns-resize border-t border-hair hover:bg-ink focus-visible:bg-ink"
            onPointerDown={(e) => {
              e.preventDefault();
              e.currentTarget.focus();
              const y0 = e.clientY, h0 = height;
              const move = (m: PointerEvent) => updateAttributes({ h: Math.min(MAX_H, Math.max(MIN_H, Math.round(h0 + m.clientY - y0))) });
              const up = () => {
                removeEventListener("pointermove", move);
                removeEventListener("pointerup", up);
              };
              addEventListener("pointermove", move);
              addEventListener("pointerup", up);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                updateAttributes({ h: Math.min(MAX_H, Math.max(MIN_H, height + (e.key === "ArrowDown" ? 40 : -40))) });
              }
            }}
          />
        )}
      </figure>
    </NodeViewWrapper>
  );
}

/** A drawing page shown inside a text page. Saved as one line: ::drawing[page-id] */
export const DrawingEmbed = Node.create({
  name: "drawing",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes: () => ({ id: { default: "" }, h: { default: null } }),
  parseHTML: () => [{ tag: "div[data-drawing]", getAttrs: (el) => ({ id: (el as HTMLElement).dataset.drawing ?? "", h: Number((el as HTMLElement).dataset.h) || null }) }],
  renderHTML: ({ node }) => ["div", { "data-drawing": node.attrs.id, "data-h": node.attrs.h ?? "" }],
  // the resize handle must get its own mouse events, not start a drag of the whole block
  addNodeView: () => ReactNodeViewRenderer(View, { stopEvent: ({ event }) => (event.target as HTMLElement | null)?.closest?.("[role=separator]") != null }),
  markdownTokenName: "drawing",
  markdownTokenizer: {
    name: "drawing",
    level: "block",
    start: (src: string) => src.indexOf("::drawing["),
    tokenize: (src: string) => {
      const m = SYNTAX.exec(src);
      return m ? ({ type: "drawing", raw: m[0], id: m[1], h: m[2] ? Math.min(MAX_H, Math.max(MIN_H, Number(m[2]))) : null } as never) : undefined;
    },
  },
  parseMarkdown: (token) => ({ type: "drawing", attrs: { id: String((token as { id?: string }).id ?? ""), h: (token as { h?: number }).h ?? null } }),
  renderMarkdown: (node: { attrs?: { id?: string; h?: number | null } }) => `::drawing[${node.attrs?.id ?? ""}${node.attrs?.h ? ` h=${node.attrs.h}` : ""}]\n`,
});
