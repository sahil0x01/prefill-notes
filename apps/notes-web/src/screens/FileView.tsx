import { useEffect, useState } from "react";
import { fileKind, fileUrl } from "../notes/files";
import { formatBytes } from "../format";
import type { FileRec } from "../notes/types";

/** A blob: address for a stored file, once it is ready. */
export function useFileUrl(id: string, rec: FileRec | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setUrl(null);
    if (rec) void fileUrl(id, rec).then((u) => live && setUrl(u));
    return () => {
      live = false;
    };
  }, [id, rec]);
  return url;
}

/** A file shown by what it is: a picture, a video or sound with controls, or a download for the rest. PDFs get a card that opens the reader. */
export function FileView({ id, rec, onOpenPdf, className = "" }: { id: string; rec: FileRec; onOpenPdf?: (id: string) => void; className?: string }) {
  const kind = fileKind(rec.mime, rec.name);
  const url = useFileUrl(id, kind === "pdf" ? undefined : rec);
  const download = async () => {
    const u = await fileUrl(id, rec);
    const a = document.createElement("a");
    a.href = u;
    a.download = rec.name;
    a.click();
  };
  if (kind === "image") return url ? <img src={url} alt={rec.name} className={`max-h-[560px] max-w-full ${className}`} /> : <Loading name={rec.name} />;
  if (kind === "video") return url ? <video src={url} controls preload="metadata" className={`max-h-[560px] w-full bg-black ${className}`} /> : <Loading name={rec.name} />;
  if (kind === "audio") return url ? <audio src={url} controls preload="metadata" className={`w-full ${className}`} /> : <Loading name={rec.name} />;
  return (
    <div className={`flex items-center gap-3 p-3 ${className}`}>
      <span className="grid size-10 shrink-0 place-items-center border border-ink font-mono text-[11px] font-semibold">{kind === "pdf" ? "PDF" : (rec.name.split(".").pop() ?? "").slice(0, 4).toUpperCase() || "FILE"}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14px] font-medium">{rec.name}</span>
        <span className="block font-mono text-[12px] text-muted">{formatBytes(rec.size)}</span>
      </span>
      {kind === "pdf" && onOpenPdf && (
        <button type="button" onClick={() => onOpenPdf(id)} className="border border-ink px-2.5 py-1 text-[13px] font-medium hover:bg-ink hover:text-paper">
          Read
        </button>
      )}
      <button type="button" onClick={download} className="border border-hair px-2.5 py-1 text-[13px] hover:border-ink">
        Download
      </button>
    </div>
  );
}

const Loading = ({ name }: { name: string }) => <p className="m-0 grid h-24 place-items-center font-mono text-[12px] text-muted">Opening {name}…</p>;

/** A file opened over the canvas. Closes on Escape or a click outside. */
export function FileLightbox({ id, rec, onClose, onOpenPdf }: { id: string; rec: FileRec; onClose: () => void; onOpenPdf?: (id: string) => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div role="dialog" aria-label={rec.name} className="fixed inset-0 z-50 grid place-items-center bg-black/55 p-6" onClick={onClose}>
      <div className="max-h-full w-full max-w-[880px] overflow-auto border border-ink bg-paper p-3" onClick={(e) => e.stopPropagation()}>
        <FileView id={id} rec={rec} onOpenPdf={onOpenPdf} />
        <div className="mt-2 flex justify-end">
          <button type="button" onClick={onClose} className="border border-ink px-3 py-1 text-[13px] font-medium hover:bg-ink hover:text-paper">
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
