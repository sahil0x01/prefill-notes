import assert from "node:assert/strict";
import test from "node:test";
import { continueList, indentList, link, wordCount, wrap, type Edit } from "./editing.ts";

const apply = (text: string, e: Edit) => text.slice(0, e.from) + e.insert + text.slice(e.to);

test("wrap bolds a selection and unwraps it again", () => {
  const e = wrap("a word here", 2, 6, "**");
  assert.equal(apply("a word here", e), "a **word** here");
  assert.deepEqual([e.selStart, e.selEnd], [4, 8]);
  const back = wrap("a **word** here", 4, 8, "**");
  assert.equal(apply("a **word** here", back), "a word here");
});

test("wrap with no selection puts the cursor between the marks", () => {
  const e = wrap("", 0, 0, "`");
  assert.equal(apply("", e), "``");
  assert.equal(e.selStart, 1);
});

test("link selects the url placeholder", () => {
  const e = link("see docs", 4, 8);
  assert.equal(apply("see docs", e), "see [docs](url)");
  assert.equal("see [docs](url)".slice(e.selStart, e.selEnd), "url");
});

test("Enter continues bullets, numbers and tasks, and ends on an empty item", () => {
  assert.equal(apply("- one", continueList("- one", 5)!), "- one\n- ");
  assert.equal(apply("3. three", continueList("3. three", 8)!), "3. three\n4. ");
  assert.equal(apply("- [x] done", continueList("- [x] done", 10)!), "- [x] done\n- [ ] ");
  assert.equal(apply("  - nested", continueList("  - nested", 10)!), "  - nested\n  - ");
  assert.equal(apply("- one\n- ", continueList("- one\n- ", 8)!), "- one\n");
  assert.equal(continueList("plain text", 10), null);
  assert.equal(continueList("- mid line", 4), null);
});

test("Tab nests list lines only", () => {
  assert.equal(apply("- a", indentList("- a", 3, false)!), "  - a");
  assert.equal(apply("  - a", indentList("  - a", 5, true)!), "- a");
  assert.equal(indentList("just text", 3, false), null);
});

test("word count", () => {
  assert.equal(wordCount(""), 0);
  assert.equal(wordCount("  one two\nthree  "), 3);
});
