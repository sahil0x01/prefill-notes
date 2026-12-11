import assert from "node:assert/strict";
import { test } from "node:test";
import { backlinks, exportLinks, linksOf } from "./links.ts";
import { plainText } from "./text.ts";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const page = (id: string, body: string, kind?: "canvas") => ({ id, version: 1, data: { type: "page" as const, notebook: "", title: id.slice(0, 2), body, kind, created: 1, updated: Number(id[0]) } });

test("links and embeds are found", () => {
  const got = linksOf(`See [[${A}|First]] and\n\n::drawing[${B}]\n\nnot [[nope]] or [x](y)`);
  assert.deepEqual([...got].sort(), [A, B]);
});

test("backlinks skip the page itself, drawings and non-links", () => {
  const pages = [page(A, `x [[${B}|B]]`), page(B, `[[${B}|me]]`), page("33333333-3333-4333-8333-333333333333", "plain"), page("44444444-4444-4444-8444-444444444444", `::drawing[${B}]`), page("55555555-5555-4555-8555-555555555555", `[[${B}|B]]`, "canvas")];
  assert.deepEqual(backlinks(pages, B).map((p) => p.id), ["44444444-4444-4444-8444-444444444444", A]);
});

test("search text and exports show titles, not ids", () => {
  assert.equal(plainText(`go to [[${A}|The plan]] now`), "go to The plan now");
  assert.equal(exportLinks(`go to [[${A}|The plan]]\n\n::file[${B}]\n`), "go to [[The plan]]\n\n(attached file)");
});
