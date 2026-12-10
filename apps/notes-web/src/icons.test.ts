import assert from "node:assert/strict";
import test from "node:test";
import { ICON_ART } from "./icons-art.ts";

test("every icon is exactly 8x8 and uses only # and .", () => {
  for (const [name, rows] of Object.entries(ICON_ART)) {
    assert.equal(rows.length, 8, `${name} has ${rows.length} rows`);
    for (const row of rows) {
      assert.equal(row.length, 8, `${name}: "${row}" is ${row.length} wide`);
      assert.match(row, /^[#.]+$/, `${name}: "${row}"`);
    }
    assert.ok(rows.some((r) => r.includes("#")), `${name} is blank`);
  }
});
