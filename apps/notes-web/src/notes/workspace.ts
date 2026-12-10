/**
 * The editor area: groups side by side (or stacked), each with its own tabs. Pure state, so
 * it can be tested without a browser. A tab is a page id; the same page may be open in more
 * than one group.
 */
export type Group = { id: string; tabs: string[]; active: string | null };
export type Workspace = { groups: Group[]; focus: string; dir: "row" | "col" };

export const MAX_GROUPS = 4;

export type Action =
  | { type: "open"; page: string; group?: string }
  | { type: "openSide"; page: string; id: string }
  | { type: "activate"; group: string; page: string }
  | { type: "focus"; group: string }
  | { type: "close"; group: string; page: string }
  | { type: "closeOthers"; group: string; page: string }
  | { type: "closeAll"; group: string }
  | { type: "split"; group: string; dir: "row" | "col"; id: string }
  | { type: "move"; page: string; from: string; to: string; index?: number }
  | { type: "prune"; exists: Set<string> };

export const initialWorkspace = (id: string): Workspace => ({ groups: [{ id, tabs: [], active: null }], focus: id, dir: "row" });

/** Take a tab out of a group; when it was the active one, the neighbour takes over. */
function without(g: Group, page: string): Group {
  const i = g.tabs.indexOf(page);
  if (i === -1) return g;
  const tabs = g.tabs.filter((t) => t !== page);
  const active = g.active === page ? (tabs[i] ?? tabs[i - 1] ?? null) : g.active;
  return { ...g, tabs, active };
}

/**
 * Drop empty groups (keeping at least one). If the group that had focus is gone, focus the one
 * that took its place.
 */
function tidy(w: Workspace, preferFocus: string): Workspace {
  const old = w.groups;
  let groups = old.length > 1 ? old.filter((g) => g.tabs.length > 0) : old;
  if (!groups.length) groups = [old[0]];
  const was = Math.max(0, old.findIndex((g) => g.id === preferFocus));
  const focus = groups.some((g) => g.id === preferFocus) ? preferFocus : groups[Math.min(was, groups.length - 1)].id;
  return { ...w, groups, focus };
}

const update = (w: Workspace, id: string, f: (g: Group) => Group): Workspace => ({ ...w, groups: w.groups.map((g) => (g.id === id ? f(g) : g)) });

function put(g: Group, page: string, index?: number): Group {
  if (g.tabs.includes(page)) return { ...g, active: page };
  const at = index ?? (g.active ? g.tabs.indexOf(g.active) + 1 : g.tabs.length);
  const tabs = [...g.tabs];
  tabs.splice(Math.max(0, Math.min(at, tabs.length)), 0, page);
  return { ...g, tabs, active: page };
}

export function reduce(w: Workspace, a: Action): Workspace {
  switch (a.type) {
    case "open": {
      const id = a.group ?? w.focus;
      if (!w.groups.some((g) => g.id === id)) return w;
      return { ...update(w, id, (g) => put(g, a.page)), focus: id };
    }

    case "openSide": {
      const i = w.groups.findIndex((g) => g.id === w.focus);
      const next = w.groups[i + 1];
      if (next) return { ...update(w, next.id, (g) => put(g, a.page)), focus: next.id };
      if (w.groups.length >= MAX_GROUPS) return reduce(w, { type: "open", page: a.page });
      const created: Group = { id: a.id, tabs: [a.page], active: a.page };
      const groups = [...w.groups];
      groups.splice(i + 1, 0, created);
      return { ...w, groups, focus: a.id };
    }

    case "activate":
      return { ...update(w, a.group, (g) => (g.tabs.includes(a.page) ? { ...g, active: a.page } : g)), focus: a.group };

    case "focus":
      return w.groups.some((g) => g.id === a.group) && w.focus !== a.group ? { ...w, focus: a.group } : w;

    case "close":
      return tidy(update(w, a.group, (g) => without(g, a.page)), w.focus);

    case "closeOthers":
      return tidy(update(w, a.group, (g) => ({ ...g, tabs: [a.page], active: a.page })), a.group);

    case "closeAll":
      return tidy(update(w, a.group, (g) => ({ ...g, tabs: [], active: null })), w.focus === a.group ? neighbour(w, a.group) : w.focus);

    case "split": {
      if (w.groups.length >= MAX_GROUPS) return w;
      const i = w.groups.findIndex((g) => g.id === a.group);
      if (i === -1) return w;
      const src = w.groups[i];
      const created: Group = { id: a.id, tabs: src.active ? [src.active] : [], active: src.active };
      const groups = [...w.groups];
      groups.splice(i + 1, 0, created);
      return { groups, focus: a.id, dir: w.groups.length === 1 ? a.dir : w.dir };
    }

    case "move": {
      const from = w.groups.find((g) => g.id === a.from);
      const to = w.groups.find((g) => g.id === a.to);
      if (!from || !to || !from.tabs.includes(a.page)) return w;
      if (a.from === a.to) {
        const old = from.tabs.indexOf(a.page);
        let at = a.index ?? from.tabs.length;
        if (old < at) at -= 1;
        const tabs = from.tabs.filter((t) => t !== a.page);
        tabs.splice(Math.max(0, Math.min(at, tabs.length)), 0, a.page);
        return { ...update(w, a.from, (g) => ({ ...g, tabs, active: a.page })), focus: a.to };
      }
      const moved = update(update(w, a.from, (g) => without(g, a.page)), a.to, (g) => put(g, a.page, a.index));
      return tidy({ ...moved, focus: a.to }, a.to);
    }

    case "prune": {
      const groups = w.groups.map((g) => g.tabs.filter((t) => !a.exists.has(t)).reduce(without, g));
      if (groups.every((g, i) => g === w.groups[i])) return w; // nothing changed: keep the same object
      return tidy({ ...w, groups }, w.focus);
    }
  }
}

function neighbour(w: Workspace, group: string): string {
  const i = w.groups.findIndex((g) => g.id === group);
  return (w.groups[i + 1] ?? w.groups[i - 1] ?? w.groups[i]).id;
}

export const activePage = (w: Workspace): string | null => w.groups.find((g) => g.id === w.focus)?.active ?? null;
