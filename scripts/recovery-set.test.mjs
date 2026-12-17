import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  link,
  mkdir,
  mkdtemp,
  rename,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("./recovery-set.mjs", import.meta.url));
const id = (index) =>
  "10000000-0000-4000-8000-" + String(index).padStart(12, "0");
const rows = [1, 2].map((n) => {
  const ids = [id(n), id(n + 2), id(n + 4)];
  return [...ids, [...ids, id(n + 6) + ".pdf"].join("/")];
});
const lines = (data) => data.map((r) => JSON.stringify(r)).join("\n");

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "df-recovery-fixture-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dump = join(root, "database.dump");
  const files = rows.map((r) =>
    join(root, "dentalflow-insurance-private", r[3]),
  );
  await writeFile(dump, "PGDMP synthetic archive");
  for (const [i, path] of files.entries()) {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, "synthetic file " + i);
  }
  const run = (input = lines(rows), digest) =>
    spawnSync(
      process.execPath,
      [
        script,
        ...(digest === undefined ? ["record", root] : ["verify", root, digest]),
      ],
      { input, encoding: "utf8", timeout: 5000 },
    );
  const receipt = run().stdout.trim();
  assert.match(receipt, /^[a-f0-9]{64}$/);
  return { run, receipt, dump, files, root };
}

function rejected(result) {
  assert.equal(result.status, 1);
  assert.equal(result.stdout, "");
  assert.match(result.stderr, /^Recovery set check failed\.[^\n]+\n$/);
  assert.doesNotMatch(
    result.stderr,
    /10000000-|df-recovery-fixture|synthetic|sensitive/i,
  );
}

test("a trusted digest matches only the original archive and files regardless of row order", async (t) => {
  const { run, receipt, dump, files } = await fixture(t);
  const ok = run(lines([...rows].reverse()), receipt);
  assert.equal(ok.status, 0);
  assert.equal(ok.stderr, "");
  assert.equal(
    ok.stdout,
    "Verified PostgreSQL archive and 2 linked private documents.\n",
  );
  rejected(run(undefined, "0".repeat(64)));
  rejected(run(undefined, "invalid"));
  await writeFile(dump, "PGDMP different archive");
  rejected(run(undefined, receipt));
  await writeFile(dump, "PGDMP synthetic archive");
  await writeFile(files[0], "synthetic file 1");
  await writeFile(files[1], "synthetic file 0");
  rejected(run(undefined, receipt));
});

test("empty, duplicate, unlinked or mismatched references cannot establish recovery", async (t) => {
  const { run } = await fixture(t);
  const [a, b] = rows;
  for (const input of [
    "",
    "sensitive malformed row",
    lines([a]),
    lines([a, b, b]),
    lines([[b[0], ...a.slice(1)], b]),
    lines([[a[0], b[1], a[2], a[3]], b]),
    lines([[a[0], a[1], b[2], a[3]], b]),
    lines([[...a.slice(0, 3), "../sensitive.pdf"], b]),
  ]) {
    rejected(run(input));
  }
});

test("incomplete or unexpected copies fail even when recording a new digest", async (t) => {
  const { run, dump, files } = await fixture(t);
  await writeFile(dump, "not a database");
  rejected(run());
  await writeFile(dump, "PGDMP synthetic archive");
  await writeFile(files[0] + ".extra", "sensitive");
  rejected(run());
  await rm(files[0] + ".extra");
  await writeFile(files[0], "");
  rejected(run());
  await rm(files[0]);
  rejected(run());
});

test("refuses symbolic links and shared file inodes", async (t) => {
  const { run, files, dump, root } = await fixture(t);
  await rm(files[0]);
  await symlink(files[1], files[0]);
  rejected(run());
  await rm(files[0]);
  await link(files[1], files[0]);
  rejected(run());
  await rm(files[0]);
  await writeFile(files[0], "synthetic file 0");
  const folder = dirname(files[0]);
  const moved = join(root, "sensitive");
  await rename(folder, moved);
  await symlink(moved, folder);
  rejected(run());
  await rm(folder);
  await rename(moved, folder);
  await rename(dump, join(root, "other"));
  await symlink(join(root, "other"), dump);
  rejected(run());
});

test("recovery bundle rejects untracked root files and directories", async (t) => {
  const { run, root, receipt } = await fixture(t);
  const extra = join(root, "untracked.txt");
  await writeFile(extra, "synthetic extra data");
  rejected(run());
  rejected(run(undefined, receipt));
  await rm(extra);
  await mkdir(extra);
  rejected(run());
  await rm(extra, { recursive: true });
  assert.equal(run(undefined, receipt).status, 0);
});

test("a trusted recovery receipt rejects equal-length document corruption", async (t) => {
  const { run, receipt, files } = await fixture(t);
  await writeFile(files[0], "synthetic file X");
  rejected(run(undefined, receipt));
  await writeFile(files[0], "synthetic file 0");
  assert.equal(run(undefined, receipt).status, 0);
});
