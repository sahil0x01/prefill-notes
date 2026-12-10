import assert from "node:assert/strict";
import test from "node:test";
import {
  add, anchor, arrowPath, contentBounds, duplicate, emptyDoc, fitView, glue, hit, move, nearestSide, parse, remove, reorder, route, serialize,
  simplify, textOf, toSvg, update, within, zoomAt, type Arrow, type Box, type Doc,
} from "./draw.ts";

const box = (id: string, x: number, y: number, w = 160, h = 72): Box => ({ t: "box", id, x, y, w, h, title: id, sub: "", style: "plain" });
const arrow = (id: string, a: Arrow["a"], b: Arrow["b"]): Arrow => ({ t: "arrow", id, a, b, label: "", dashed: false, head: true });
const doc = (...els: Doc["els"]): Doc => ({ v: 1, els });

test("parse is defensive and round-trips", () => {
  const d = doc(box("a", 0, 0), arrow("r", { x: 1, y: 2 }, { x: 3, y: 4, to: "a", side: "left" }));
  assert.deepEqual(parse(serialize(d)), d);
  for (const bad of ["", "nope", "[]", '{"els":5}', "null"]) assert.deepEqual(parse(bad), emptyDoc());
  const messy = parse(JSON.stringify({ els: [
    { t: "box", id: "x", x: "far", y: 1e12, title: 5 }, { t: "box", id: "x" }, { t: "mystery", id: "m" }, { id: "" },
    { t: "image", id: "i", src: "javascript:alert(1)" }, { t: "pen", id: "p", pts: [1, 2] },
  ] }));
  assert.equal(messy.els.length, 1);
  assert.equal(messy.els[0].t === "box" && messy.els[0].x, 0);
  assert.equal(messy.els[0].t === "box" && messy.els[0].y, 1e6);
});

test("arrows route at right angles and leave the sides they are glued to", () => {
  // free: one bend, or straight when aligned
  assert.deepEqual(route({ x: 0, y: 0 }, undefined, { x: 100, y: 0 }, undefined), [{ x: 0, y: 0 }, { x: 100, y: 0 }]);
  assert.deepEqual(route({ x: 0, y: 0 }, undefined, { x: 100, y: 50 }, undefined), [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }]);
  // right side to left side: a Z with the bend halfway
  assert.deepEqual(route({ x: 0, y: 0 }, "right", { x: 100, y: 40 }, "left"), [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 40 }, { x: 100, y: 40 }]);
  // right side to a top side: an L
  assert.deepEqual(route({ x: 0, y: 0 }, "right", { x: 100, y: 40 }, "top"), [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 40 }]);
  // going backwards still starts and ends on the glued points
  const back = route({ x: 100, y: 0 }, "right", { x: 0, y: 40 }, "left");
  assert.deepEqual(back[0], { x: 100, y: 0 });
  assert.deepEqual(back[back.length - 1], { x: 0, y: 40 });
  // every segment is horizontal or vertical
  for (const p of [back, route({ x: 5, y: 5 }, "bottom", { x: -40, y: 90 }, "right")])
    for (let i = 1; i < p.length; i++) assert.equal(p[i].x === p[i - 1].x || p[i].y === p[i - 1].y, true);
});

test("a glued arrow follows its box; moving the arrow alone frees it", () => {
  let d = doc(box("a", 0, 0), box("b", 400, 0), arrow("r", { x: 0, y: 0, to: "a", side: "right" }, { x: 0, y: 0, to: "b", side: "left" }));
  const p0 = arrowPath(d, d.els[2] as Arrow);
  assert.deepEqual([p0[0], p0[p0.length - 1]], [{ x: 160, y: 36 }, { x: 400, y: 36 }]);
  d = move(d, ["b"], 0, 80);
  assert.deepEqual(arrowPath(d, d.els[2] as Arrow).at(-1), { x: 400, y: 116 });
  const alone = move(d, ["r"], 10, 10);
  const r = alone.els[2] as Arrow;
  assert.equal(r.a.to, undefined);
  assert.deepEqual([r.a.x, r.a.y], [170, 46]);
  const together = move(d, ["a", "r"], 8, 8);
  assert.equal((together.els[2] as Arrow).a.to, "a");
  assert.equal((together.els[2] as Arrow).b.to, undefined);
});

test("deleting a box leaves its arrows in place, free", () => {
  const d = doc(box("a", 0, 0), arrow("r", { x: 0, y: 0, to: "a", side: "right" }, { x: 300, y: 36 }));
  const out = remove(d, ["a"]);
  assert.equal(out.els.length, 1);
  const r = out.els[0] as Arrow;
  assert.deepEqual([r.a.to, r.a.x, r.a.y], [undefined, 160, 36]);
});

test("duplicate keeps glue between copies and reorder works", () => {
  let n = 0;
  const d = doc(box("a", 0, 0), box("b", 300, 0), arrow("r", { x: 0, y: 0, to: "a", side: "right" }, { x: 0, y: 0, to: "b", side: "left" }));
  const { doc: out, ids } = duplicate(d, ["a", "b", "r"], () => `n${++n}`);
  assert.deepEqual(ids, ["n1", "n2", "n3"]);
  const copy = out.els[5] as Arrow;
  assert.deepEqual([copy.a.to, copy.b.to], ["n1", "n2"]);
  assert.equal((out.els[3] as Box).x, 16);
  assert.deepEqual(reorder(d, ["a"], "front").els.map((e) => e.id), ["b", "r", "a"]);
  assert.deepEqual(reorder(d, ["r"], "back").els.map((e) => e.id), ["r", "a", "b"]);
});

test("hit testing: topmost element, thin things need a near miss", () => {
  const d = doc(box("a", 0, 0), box("b", 100, 20), arrow("r", { x: 0, y: 200 }, { x: 200, y: 200 }));
  assert.equal(hit(d, { x: 120, y: 30 }, 6), "b"); // overlap: the later one wins
  assert.equal(hit(d, { x: 10, y: 10 }, 6), "a");
  assert.equal(hit(d, { x: 100, y: 203 }, 6), "r");
  assert.equal(hit(d, { x: 100, y: 215 }, 6), null);
  assert.deepEqual(within(d, { x: -5, y: -5, w: 50, h: 50 }), ["a"]);
});

test("glue finds a side near a box, and nearestSide picks by direction", () => {
  const d = doc(box("a", 0, 0));
  assert.deepEqual(glue(d, { x: 170, y: 36 }, 12), { to: "a", side: "right" });
  assert.deepEqual(glue(d, { x: 80, y: -8 }, 12), { to: "a", side: "top" });
  assert.equal(glue(d, { x: 300, y: 300 }, 12), null);
  assert.equal(glue(d, { x: 170, y: 36 }, 12, "a"), null);
  assert.equal(nearestSide({ x: 0, y: 0, w: 100, h: 100 }, { x: 50, y: 99 }), "bottom");
  assert.deepEqual(anchor({ x: 0, y: 0, w: 100, h: 50 }, "left"), { x: 0, y: 25 });
});

test("simplify thins a stroke but keeps its corners", () => {
  const line = Array.from({ length: 50 }, (_, i) => ({ x: i, y: 0 }));
  assert.equal(simplify(line, 1).length, 2);
  const corner = [...line, ...Array.from({ length: 50 }, (_, i) => ({ x: 49, y: i + 1 }))];
  const s = simplify(corner, 1);
  assert.equal(s.length, 3);
  assert.deepEqual(s[1], { x: 49, y: 0 });
});

test("zoom keeps the point under the cursor still; fit centres the content", () => {
  const v = zoomAt({ x: 10, y: 20, k: 1 }, 2, 100, 100);
  assert.deepEqual([v.k, (100 - v.x) / v.k, (100 - v.y) / v.k], [2, 90, 80]);
  assert.equal(zoomAt({ x: 0, y: 0, k: 1 }, 99, 0, 0).k, 3);
  const f = fitView({ x: 0, y: 0, w: 200, h: 100 }, 1000, 800);
  assert.equal(f.k, 1);
  assert.deepEqual([f.x + 100 * f.k, f.y + 50 * f.k], [500, 400]);
  assert.equal(fitView({ x: 0, y: 0, w: 4000, h: 100 }, 1000, 800).k < 0.3, true);
});

test("text for search, bounds and svg export", () => {
  const d = doc({ ...box("a", 0, 0), title: "Browser", sub: "React SPA" }, { ...arrow("r", { x: 0, y: 0 }, { x: 50, y: 0 }), label: "HTTPS" });
  assert.equal(textOf(d), "Browser\nReact SPA\nHTTPS");
  assert.deepEqual(contentBounds(d), { x: 0, y: 0, w: 160, h: 72 });
  const svg = toSvg(update<Box>(d, "a", { title: "<b>&" }));
  assert.match(svg, /^<svg /);
  assert.match(svg, /&lt;b&gt;&amp;/);
  assert.equal(add(emptyDoc(), box("z", 0, 0)).els.length, 1);
});
