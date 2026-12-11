import type { FileRec } from "./types";

/** One file is one encrypted record, so there is a ceiling. Bigger files wait for object storage. */
export const MAX_FILE_BYTES = 25 * 1024 * 1024;

export type FileKind = "image" | "video" | "audio" | "pdf" | "other";

const IMAGE = new Set(["image/png", "image/jpeg", "image/webp", "image/gif", "image/avif"]);
const VIDEO = new Set(["video/mp4", "video/webm", "video/ogg", "video/quicktime"]);
const AUDIO = new Set(["audio/mpeg", "audio/wav", "audio/ogg", "audio/mp4", "audio/webm", "audio/x-m4a", "audio/aac"]);

/** What a file is, from its type and name. Only these kinds are ever shown inline; SVG and HTML never are. */
export function fileKind(mime: string, name = ""): FileKind {
  const m = mime.toLowerCase();
  if (m === "application/pdf" || (!m && /\.pdf$/i.test(name))) return "pdf";
  if (IMAGE.has(m)) return "image";
  if (VIDEO.has(m)) return "video";
  if (AUDIO.has(m)) return "audio";
  return "other";
}

export const isPdf = (f: File) => fileKind(f.type, f.name) === "pdf";

/** The browser's File as a record, base64 without the data-URL prefix. */
export function readFile(f: File): Promise<Omit<FileRec, "created"> | null> {
  if (f.size === 0 || f.size > MAX_FILE_BYTES) return Promise.resolve(null);
  return new Promise((resolve) => {
    const r = new FileReader();
    r.onload = () => {
      const s = String(r.result);
      resolve({ type: "file", name: f.name || "file", mime: f.type || "application/octet-stream", size: f.size, data: s.slice(s.indexOf(",") + 1) });
    };
    r.onerror = () => resolve(null);
    r.readAsDataURL(f);
  });
}

const urls = new Map<string, string>();

/** A blob: address for the bytes, made once per record. The caller never has to revoke it. */
export async function fileUrl(id: string, rec: FileRec): Promise<string> {
  const have = urls.get(id);
  if (have) return have;
  const bytes = Uint8Array.from(atob(rec.data), (c) => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: rec.mime }));
  urls.set(id, url);
  return url;
}

export async function fileBytes(rec: FileRec): Promise<Uint8Array> {
  return Uint8Array.from(atob(rec.data), (c) => c.charCodeAt(0));
}

/** What a PDF page keeps in its body: which file, and the marks on it. */
export type PdfMark =
  | { id: string; t: "hl"; page: number; color: string; /** [x, y, w, h] as fractions of the page */ rects: [number, number, number, number][]; text?: string }
  | { id: string; t: "ink"; page: number; color: string; w: number; pts: [number, number][] }
  | { id: string; t: "note"; page: number; x: number; y: number; text: string };
export type PdfDoc = { v: 1; file: string; marks: PdfMark[] };

export function parsePdf(body: string): PdfDoc {
  try {
    const d = JSON.parse(body) as Partial<PdfDoc>;
    if (typeof d.file === "string") return { v: 1, file: d.file, marks: Array.isArray(d.marks) ? d.marks : [] };
  } catch {
    /* fall through */
  }
  return { v: 1, file: "", marks: [] };
}
export const serializePdf = (d: PdfDoc) => JSON.stringify(d);
