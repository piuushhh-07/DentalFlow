import assert from "node:assert/strict";
import test from "node:test";

import { patientDirectoryHref } from "./patient-directory-navigation";

const base = "/clinic/10000000-0000-4000-8000-000000000001/patients";

test("patient directory preserves archive mode, search and page", () => {
  assert.equal(
    patientDirectoryHref(base, { archived: true, query: "A & B", page: 2 }),
    base + "?view=archived&q=A+%26+B&page=2",
  );
  assert.equal(
    patientDirectoryHref(base, { archived: true }),
    base + "?view=archived",
  );
  assert.equal(
    patientDirectoryHref(base, { query: "name", page: 1 }),
    base + "?q=name",
  );
  assert.equal(patientDirectoryHref(base), base);
});
