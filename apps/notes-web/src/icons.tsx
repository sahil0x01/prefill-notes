/**
 * Pixel icons. Each is an 8x8 bitmap drawn as text ('#' is a lit pixel), so they stay crisp,
 * take the current text colour, and sit on the same 2px pixel grid as the dither loader.
 * Default size is 2 (16px). Use `size={6}` for an illustration.
 */
import { ICON_ART, type IconName } from "./icons-art";

export type { IconName };

/** Rows of lit pixels become one path of 1-pixel-tall runs. */
function toPath(rows: string[]): string {
  let d = "";
  rows.forEach((row, y) => {
    for (const run of row.matchAll(/#+/g)) d += `M${run.index} ${y}h${run[0].length}v1h-${run[0].length}z`;
  });
  return d;
}

const PATHS = new Map(Object.entries(ICON_ART).map(([name, rows]) => [name, toPath(rows)]));

export function Icon({ name, size = 2, className = "" }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      viewBox="0 0 8 8"
      width={8 * size}
      height={8 * size}
      fill="currentColor"
      shapeRendering="crispEdges"
      aria-hidden
      focusable="false"
      className={`shrink-0 ${className}`}
    >
      <path d={PATHS.get(name)} />
    </svg>
  );
}
