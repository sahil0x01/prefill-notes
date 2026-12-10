/** What goes inside an encrypted record. The server never sees any of this. */
export type Notebook = {
  type: "notebook";
  name: string;
  /** Index into the cover patterns. */
  cover: number;
  created: number;
  /** The folder this one sits in; absent or null means top level. */
  parent?: string | null;
};

export type Page = {
  type: "page";
  notebook: string;
  title: string;
  /** The text (markdown), or for a canvas the drawing as JSON. */
  body: string;
  /** Absent for text pages. */
  kind?: "canvas";
  created: number;
  updated: number;
};

/** The pixels of an image on a drawing: its own record so a drawing itself stays small. */
export type Picture = { type: "image"; data: string; created: number };

export type Content = Notebook | Page | Picture;

/** A decrypted record plus the version the server last confirmed. */
export type Entry<T extends Content = Content> = { id: string; version: number; data: T };

export const isNotebook = (e: Entry): e is Entry<Notebook> => e.data.type === "notebook";
export const isPage = (e: Entry): e is Entry<Page> => e.data.type === "page";

export const isPicture = (e: Entry): e is Entry<Picture> => e.data.type === "image";

export function isContent(value: unknown): value is Content {
  const v = value as Content | null;
  if (!v || typeof v !== "object") return false;
  if (v.type === "notebook") return typeof v.name === "string";
  if (v.type === "page") return typeof v.notebook === "string" && typeof v.title === "string" && typeof v.body === "string";
  if (v.type === "image") return typeof v.data === "string" && v.data.startsWith("data:image/");
  return false;
}
