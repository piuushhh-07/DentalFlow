import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { pathToFileURL } from "node:url";

import { GET } from "@/app/api/health/route";

test("readiness allows slower transaction acquisition and requires a successful database query", async (t) => {
  const require = createRequire(import.meta.url);
  const serverOnlyStub = pathToFileURL(
    require.resolve("next/dist/compiled/server-only/empty.js"),
  ).href;
  const hooks = require("node:module").registerHooks({
    resolve(
      specifier: string,
      context: object,
      next: (name: string, context: object) => unknown,
    ) {
      if (specifier === "server-only")
        return { url: serverOnlyStub, shortCircuit: true };
      return next(specifier, context);
    },
  });
  t.after(() => hooks.deregister());
  const { prisma } = await import("@/lib/db/prisma");
  let queryFails = false;
  let queries = 0;
  Object.defineProperty(prisma, "$transaction", {
    configurable: true,
    value: async (
      run: (tx: {
        $queryRaw: (sql: TemplateStringsArray) => number;
      }) => Promise<unknown>,
      options: { maxWait: number; timeout: number },
    ) => {
      assert.ok(options.maxWait >= 1_600);
      assert.ok(options.timeout > 0);
      assert.ok(options.maxWait + options.timeout <= 5_000);
      return run({
        $queryRaw(sql) {
          assert.equal(sql.join(""), "SELECT 1");
          queries++;
          if (queryFails) throw new Error("synthetic database failure");
          return 1;
        },
      });
    },
  });
  t.after(() => Reflect.deleteProperty(prisma, "$transaction"));
  assert.equal((await GET()).status, 200);
  queryFails = true;
  assert.equal((await GET()).status, 503);
  assert.equal(queries, 2);
});
