import assert from "node:assert/strict";
import test from "node:test";
import { canMoveFolder, childFolders, childPages, descendants, pathOf, subtree, type Folder } from "./tree.ts";
import { MAX_GROUPS, activePage, initialWorkspace, reduce, type Workspace } from "./workspace.ts";
import type { Entry, Page } from "./types.ts";

const folder = (id: string, name: string, parent: string | null = null): Folder => ({ id, version: 1, data: { type: "notebook", name, cover: 0, created: 0, parent } });
const page = (id: string, title: string, notebook: string): Entry<Page> => ({ id, version: 1, data: { type: "page", title, notebook, body: "", created: 0, updated: 0 } });

const folders = [folder("a", "Work"), folder("b", "Projects", "a"), folder("c", "Old", "b"), folder("z", "alpha")];
const pages = [page("p1", "Top", ""), page("p2", "In work", "a"), page("p3", "Deep", "c"), page("p4", "Orphan", "gone")];

test("children are sorted and the top level also holds pages with no folder", () => {
  assert.deepEqual(childFolders(folders, null).map((f) => f.id), ["z", "a"]); // alpha, Work
  assert.deepEqual(childFolders(folders, "a").map((f) => f.id), ["b"]);
  assert.deepEqual(childPages(pages, folders, null).map((p) => p.id), ["p4", "p1"]); // Orphan, Top
  assert.deepEqual(childPages(pages, folders, "c").map((p) => p.id), ["p3"]);
});

test("descendants, moves and cycles", () => {
  assert.deepEqual([...descendants(folders, "a")].sort(), ["b", "c"]);
  assert.equal(canMoveFolder(folders, "a", "c"), false); // into its own child
  assert.equal(canMoveFolder(folders, "a", "a"), false);
  assert.equal(canMoveFolder(folders, "c", "z"), true);
  assert.equal(canMoveFolder(folders, "c", null), true);
  // a corrupt cycle does not hang
  const bad = [folder("x", "X", "y"), folder("y", "Y", "x")];
  assert.ok(descendants(bad, "x").size <= 2);
  assert.ok(pathOf(bad, "x").length <= 2);
});

test("pathOf and subtree", () => {
  assert.deepEqual(pathOf(folders, "c").map((f) => f.data.name), ["Work", "Projects", "Old"]);
  assert.deepEqual(pathOf(folders, "nope"), []);
  const s = subtree(folders, pages, "a");
  assert.deepEqual(s.folderIds.sort(), ["a", "b", "c"]);
  assert.deepEqual(s.pageIds.sort(), ["p2", "p3"]);
});

// ── workspace

const w0 = initialWorkspace("g1");
const ids = (w: Workspace) => w.groups.map((g) => `${g.id}:${g.tabs.join(",")}|${g.active}`);

test("open adds a tab after the active one and focuses it", () => {
  let w = reduce(w0, { type: "open", page: "a" });
  w = reduce(w, { type: "open", page: "b" });
  w = reduce(w, { type: "open", page: "c" });
  w = reduce(w, { type: "activate", group: "g1", page: "a" });
  w = reduce(w, { type: "open", page: "d" });
  assert.deepEqual(ids(w), ["g1:a,d,b,c|d"]);
  assert.equal(activePage(reduce(w, { type: "open", page: "b" })), "b"); // already open: just activate
  assert.equal(reduce(w, { type: "open", page: "b" }).groups[0].tabs.length, 4);
});

test("closing the active tab selects its neighbour; closing the last empties the group", () => {
  let w = ["a", "b", "c"].reduce((acc, page) => reduce(acc, { type: "open", page }), w0);
  w = reduce(w, { type: "activate", group: "g1", page: "b" });
  w = reduce(w, { type: "close", group: "g1", page: "b" });
  assert.deepEqual(ids(w), ["g1:a,c|c"]);
  w = reduce(w, { type: "close", group: "g1", page: "c" });
  assert.deepEqual(ids(w), ["g1:a|a"]);
  w = reduce(w, { type: "close", group: "g1", page: "a" });
  assert.deepEqual(ids(w), ["g1:|null"]); // the only group stays
});

test("split copies the active page into a new focused group; closing it removes the group", () => {
  let w = reduce(w0, { type: "open", page: "a" });
  w = reduce(w, { type: "split", group: "g1", dir: "col", id: "g2" });
  assert.deepEqual(ids(w), ["g1:a|a", "g2:a|a"]);
  assert.equal(w.focus, "g2");
  assert.equal(w.dir, "col");
  w = reduce(w, { type: "close", group: "g2", page: "a" });
  assert.deepEqual(ids(w), ["g1:a|a"]);
  assert.equal(w.focus, "g1");
});

test("never more than the maximum number of groups", () => {
  let w = reduce(w0, { type: "open", page: "a" });
  for (let i = 0; i < MAX_GROUPS + 2; i++) w = reduce(w, { type: "split", group: w.focus, dir: "row", id: `s${i}` });
  assert.equal(w.groups.length, MAX_GROUPS);
});

test("openSide uses the next group, or makes one", () => {
  let w = reduce(w0, { type: "open", page: "a" });
  w = reduce(w, { type: "openSide", page: "b", id: "g2" });
  assert.deepEqual(ids(w), ["g1:a|a", "g2:b|b"]);
  w = reduce(w, { type: "focus", group: "g1" });
  w = reduce(w, { type: "openSide", page: "c", id: "unused" });
  assert.deepEqual(ids(w), ["g1:a|a", "g2:b,c|c"]);
});

test("move reorders within a group and between groups", () => {
  let w = ["a", "b", "c"].reduce((acc, page) => reduce(acc, { type: "open", page }), w0);
  w = reduce(w, { type: "move", page: "a", from: "g1", to: "g1", index: 3 });
  assert.deepEqual(ids(w), ["g1:b,c,a|a"]);
  w = reduce(w, { type: "move", page: "c", from: "g1", to: "g1", index: 0 });
  assert.deepEqual(ids(w), ["g1:c,b,a|c"]);
  w = reduce(w, { type: "split", group: "g1", dir: "row", id: "g2" });
  w = reduce(w, { type: "move", page: "b", from: "g1", to: "g2", index: 0 });
  assert.deepEqual(ids(w), ["g1:c,a|c", "g2:b,c|b"]);
  // moving a group's last tab away removes that group
  const solo = reduce(reduce(reduce(w0, { type: "open", page: "x" }), { type: "split", group: "g1", dir: "row", id: "g2" }), { type: "close", group: "g2", page: "x" });
  assert.equal(solo.groups.length, 1);
});

test("prune drops tabs for pages that are gone", () => {
  let w = ["a", "b", "c"].reduce((acc, page) => reduce(acc, { type: "open", page }), w0);
  w = reduce(w, { type: "prune", exists: new Set(["a", "c"]) });
  assert.deepEqual(ids(w), ["g1:a,c|c"]);
  w = reduce(w, { type: "closeOthers", group: "g1", page: "a" });
  assert.deepEqual(ids(w), ["g1:a|a"]);
  w = reduce(w, { type: "closeAll", group: "g1" });
  assert.deepEqual(ids(w), ["g1:|null"]);
});
