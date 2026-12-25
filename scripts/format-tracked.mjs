import { execFileSync, spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const prettierMode = process.argv[2] ?? "--check";
if (prettierMode !== "--check" && prettierMode !== "--write") {
  throw new Error("Usage: node scripts/format-tracked.mjs [--write]");
}
const prettier = resolve(
  root,
  "node_modules",
  "prettier",
  "bin",
  "prettier.cjs",
);
const files = execFileSync("git", ["ls-files", "-z"], {
  cwd: root,
  encoding: "utf8",
})
  .split("\0")
  .filter(Boolean);

const batches = [];
let batch = [];
let batchLength = 0;
for (const file of files) {
  const argumentLength = file.length + 3;
  if (batch.length > 0 && batchLength + argumentLength > 20_000) {
    batches.push(batch);
    batch = [];
    batchLength = 0;
  }
  batch.push(file);
  batchLength += argumentLength;
}
if (batch.length > 0) batches.push(batch);

let failed = false;
for (const batch of batches) {
  const result = spawnSync(
    process.execPath,
    [prettier, prettierMode, "--ignore-unknown", ...batch],
    { cwd: root, stdio: "inherit", windowsHide: true },
  );
  if (result.error) throw result.error;
  if (result.status !== 0) failed = true;
}

if (failed) process.exitCode = 1;
