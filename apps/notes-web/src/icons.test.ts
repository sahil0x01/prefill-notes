import assert from "node:assert/strict";
import test from "node:test";
import { ICON_ART } from "./icons-art.ts";

test("every icon is exactly 10x10 and uses only # and .", () => {
  for (const [name, rows] of Object.entries(ICON_ART)) {
    assert.equal(rows.length, 10, `${name} has ${rows.length} rows`);
    for (const row of rows) {
      assert.equal(row.length, 10, `${name}: "${row}" is ${row.length} wide`);
      assert.match(row, /^[#.]+$/, `${name}: "${row}"`);
    }
    assert.ok(rows.some((r) => r.includes("#")), `${name} is blank`);
  }
});
