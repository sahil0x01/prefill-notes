import { parse, textOf, toSvg } from "./draw";
import { plainText, wordCount } from "./text";
import type { Page } from "./types";

export const isCanvas = (p: Page) => p.kind === "canvas";

/** Searchable words: a text page's markdown without syntax, or the labels in a drawing. */
export const searchText = (p: Page) => (isCanvas(p) ? textOf(parse(p.body)).replace(/\s+/g, " ").trim() : plainText(p.body));

export const wordsIn = (p: Page) => (isCanvas(p) ? wordCount(textOf(parse(p.body))) : wordCount(p.body));

/** What exporting this page produces: markdown for text, an SVG for a drawing. */
export function exportOf(p: Page, image?: (blob: string) => string | undefined): { ext: string; mime: string; text: string } {
  if (isCanvas(p)) return { ext: "svg", mime: "image/svg+xml", text: toSvg(parse(p.body), 24, image) };
  return { ext: "md", mime: "text/markdown", text: `# ${p.title || "Untitled"}\n\n${p.body}\n` };
}
