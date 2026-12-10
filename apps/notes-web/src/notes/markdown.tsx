import type { ReactNode } from "react";

/**
 * A small markdown renderer that builds React elements directly. There is no HTML string and
 * no innerHTML anywhere, so a note can never inject markup or script into the page.
 *
 * Supports: headings, paragraphs, **bold**, *italic*, ~~strike~~, `code`, fenced code,
 * links (http, https, mailto only), bullet / numbered / task lists, quotes and rules.
 */

const SAFE_LINK = /^(https?:\/\/|mailto:)/i;

const INLINE = /(`[^`\n]+`)|(\*\*[^*\n]+?\*\*)|(~~[^~\n]+?~~)|(\*[^*\s][^*\n]*?\*)|(\[[^\]\n]+\]\([^)\s]+\))/;

export function renderInline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  let rest = text;
  let n = 0;
  while (rest) {
    const m = INLINE.exec(rest);
    if (!m) {
      out.push(rest);
      break;
    }
    if (m.index > 0) out.push(rest.slice(0, m.index));
    const tok = m[0];
    const key = n++;
    if (m[1]) {
      out.push(
        <code key={key} className="bg-hair/70 px-1 py-px font-mono text-[0.88em]">
          {tok.slice(1, -1)}
        </code>,
      );
    } else if (m[2]) {
      out.push(<strong key={key}>{renderInline(tok.slice(2, -2))}</strong>);
    } else if (m[3]) {
      out.push(<del key={key}>{renderInline(tok.slice(2, -2))}</del>);
    } else if (m[4]) {
      out.push(<em key={key}>{renderInline(tok.slice(1, -1))}</em>);
    } else {
      const close = tok.indexOf("](");
      const label = tok.slice(1, close);
      const href = tok.slice(close + 2, -1);
      out.push(
        SAFE_LINK.test(href) ? (
          <a key={key} href={href} target="_blank" rel="noopener noreferrer nofollow" className="underline decoration-2 underline-offset-4">
            {label}
          </a>
        ) : (
          label
        ),
      );
    }
    rest = rest.slice(m.index + tok.length);
  }
  return out;
}

const LIST = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
const TASK = /^\[( |x|X)\]\s+(.*)$/;
const HEADING = /^(#{1,6})\s+(.*)$/;
const RULE = /^\s*([-*_])(\s*\1){2,}\s*$/;

const HEADING_CLASS = [
  "",
  "mt-8 mb-3 text-[28px] leading-tight font-semibold tracking-[-0.025em]",
  "mt-7 mb-2 text-[22px] leading-tight font-semibold tracking-[-0.02em]",
  "mt-6 mb-2 text-[18px] leading-snug font-semibold",
  "mt-5 mb-1 text-[16px] font-semibold",
  "mt-4 mb-1 text-[15px] font-semibold",
  "mt-4 mb-1 text-[14px] font-semibold text-muted",
];

export function Markdown({ source, onToggleTask }: { source: string; onToggleTask?: (line: number) => void }) {
  const lines = source.split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const key = i;

    if (!line.trim()) {
      i++;
      continue;
    }

    // fenced code
    if (/^\s*```/.test(line)) {
      const code: string[] = [];
      i++;
      while (i < lines.length && !/^\s*```/.test(lines[i])) code.push(lines[i++]);
      i++; // closing fence
      blocks.push(
        <pre key={key} className="my-4 overflow-x-auto bg-hair/60 p-4 font-mono text-[13.5px] leading-[1.6]">
          <code>{code.join("\n")}</code>
        </pre>,
      );
      continue;
    }

    const h = HEADING.exec(line);
    if (h) {
      const level = h[1].length;
      const Tag = `h${level}` as "h1";
      blocks.push(
        <Tag key={key} className={HEADING_CLASS[level]}>
          {renderInline(h[2])}
        </Tag>,
      );
      i++;
      continue;
    }

    if (RULE.test(line)) {
      blocks.push(<hr key={key} className="my-6 border-hair" />);
      i++;
      continue;
    }

    if (/^\s*>/.test(line)) {
      const quote: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) quote.push(lines[i++].replace(/^\s*>\s?/, ""));
      blocks.push(
        <blockquote key={key} className="my-4 border-l-2 border-ink pl-4 text-muted">
          <Markdown source={quote.join("\n")} />
        </blockquote>,
      );
      continue;
    }

    if (LIST.test(line)) {
      const items: ReactNode[] = [];
      while (i < lines.length && LIST.test(lines[i])) {
        const [, indent, marker, content] = LIST.exec(lines[i])!;
        const task = TASK.exec(content);
        const at = i;
        const depth = Math.min(Math.floor(indent.replace(/\t/g, "  ").length / 2), 6);
        items.push(
          <li key={i} className="flex gap-2 py-0.5" style={{ marginLeft: depth * 20 }}>
            {task ? (
              <input
                type="checkbox"
                checked={task[1] !== " "}
                disabled={!onToggleTask}
                onChange={() => onToggleTask?.(at)}
                aria-label={task[2]}
                className="mt-[7px] size-4 shrink-0 accent-ink"
              />
            ) : (
              <span aria-hidden className="w-4 shrink-0 text-right font-mono text-[0.85em] leading-[1.9] text-muted">
                {/\d/.test(marker) ? marker : "•"}
              </span>
            )}
            <span className={task && task[1] !== " " ? "text-muted line-through" : ""}>{renderInline(task ? task[2] : content)}</span>
          </li>,
        );
        i++;
      }
      blocks.push(
        <ul key={key} className="my-3">
          {items}
        </ul>,
      );
      continue;
    }

    // paragraph: runs until a blank line or the start of another block
    const para: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^\s*```/.test(lines[i]) &&
      !HEADING.test(lines[i]) &&
      !LIST.test(lines[i]) &&
      !/^\s*>/.test(lines[i]) &&
      !RULE.test(lines[i])
    ) {
      para.push(lines[i++]);
    }
    blocks.push(
      <p key={key} className="my-3 break-words whitespace-pre-wrap">
        {renderInline(para.join("\n"))}
      </p>,
    );
  }

  return <>{blocks}</>;
}

/** Flip the checkbox on one line of the source. */
export function toggleTask(source: string, line: number): string {
  const lines = source.split("\n");
  lines[line] = lines[line].replace(/\[( |x|X)\]/, (_, c: string) => (c === " " ? "[x]" : "[ ]"));
  return lines.join("\n");
}
