/**
 * Pure text-editing helpers for the page editor. Each takes the text and the selection and
 * returns a replacement (`from..to` becomes `insert`) plus where to put the selection after,
 * or null to let the browser do its default thing.
 */
export type Edit = { from: number; to: number; insert: string; selStart: number; selEnd: number };

const LIST_LINE = /^(\s*)([-*+]|\d+[.)])\s+(\[( |x|X)\]\s+)?(.*)$/;

function lineBounds(text: string, pos: number): [number, number] {
  const start = text.lastIndexOf("\n", pos - 1) + 1;
  const nl = text.indexOf("\n", pos);
  return [start, nl === -1 ? text.length : nl];
}

/** **bold**, *italic*, `code`: wrap the selection, or unwrap it if it is already wrapped. */
export function wrap(text: string, start: number, end: number, mark: string): Edit {
  const n = mark.length;
  if (text.slice(start - n, start) === mark && text.slice(end, end + n) === mark) {
    return { from: start - n, to: end + n, insert: text.slice(start, end), selStart: start - n, selEnd: end - n };
  }
  return { from: start, to: end, insert: mark + text.slice(start, end) + mark, selStart: start + n, selEnd: end + n };
}

/** Link: wraps the selection as [text](url) and selects "url" so it can be typed over. */
export function link(text: string, start: number, end: number): Edit {
  const label = text.slice(start, end) || "link";
  const insert = `[${label}](url)`;
  const urlStart = start + label.length + 3;
  return { from: start, to: end, insert, selStart: urlStart, selEnd: urlStart + 3 };
}

/** Enter in a list: carry on the list, or end it when the item is empty. */
export function continueList(text: string, pos: number): Edit | null {
  const [start, end] = lineBounds(text, pos);
  if (pos !== end) return null; // only at the end of a line
  const m = LIST_LINE.exec(text.slice(start, end));
  if (!m) return null;
  const [, indent, marker, task, , content] = m;
  if (!content.trim() && !task) {
    // empty item: remove the bullet and finish the list
    return { from: start, to: end, insert: "", selStart: start, selEnd: start };
  }
  if (!content.trim() && task) {
    return { from: start, to: end, insert: "", selStart: start, selEnd: start };
  }
  const next = /\d/.test(marker) ? `${parseInt(marker, 10) + 1}${marker.slice(-1)}` : marker;
  const insert = `\n${indent}${next} ${task ? "[ ] " : ""}`;
  const at = pos + insert.length;
  return { from: pos, to: pos, insert, selStart: at, selEnd: at };
}

/** Tab / Shift+Tab on a list line nests or un-nests it. Elsewhere Tab keeps its normal job. */
export function indentList(text: string, pos: number, outdent: boolean): Edit | null {
  const [start, end] = lineBounds(text, pos);
  const line = text.slice(start, end);
  if (!LIST_LINE.test(line)) return null;
  if (outdent) {
    const lead = /^( {1,2}|\t)/.exec(line);
    if (!lead) return { from: start, to: start, insert: "", selStart: pos, selEnd: pos };
    const cut = lead[0].length;
    return { from: start, to: start + cut, insert: "", selStart: Math.max(start, pos - cut), selEnd: Math.max(start, pos - cut) };
  }
  return { from: start, to: start, insert: "  ", selStart: pos + 2, selEnd: pos + 2 };
}

export function wordCount(text: string): number {
  const t = text.trim();
  return t ? t.split(/\s+/).length : 0;
}
