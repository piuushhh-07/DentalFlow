import assert from "node:assert/strict";
import test from "node:test";

import { csvCell } from "./csv-export";

test("CSV cells quote and neutralize spreadsheet formulas", () => {
  assert.equal(csvCell('Dental "Flow"\nClinic'), '"Dental ""Flow"" Clinic"');
  for (const prefix of ["=", "+", "-", "@"]) {
    assert.equal(csvCell(`${prefix}1+1`), `"'${prefix}1+1"`);
  }
  assert.equal(csvCell("  =1+1"), '"\'  =1+1"');
});

test("CSV cells neutralize formulas after Unicode whitespace", () => {
  for (const prefix of ["\u00a0", "\u200b", "\ufeff", "\u3000"]) {
    assert.equal(csvCell(prefix + "=1+1"), '"' + "'" + prefix + '=1+1"');
  }
});
