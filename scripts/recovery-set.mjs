// Offline only. Feed JSON lines from the matching database snapshot on stdin.
// Keep the original digest independently of the backup being verified.
import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { lstat, open, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";

const bucket = "dentalflow-insurance-private";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function requireValid(condition) {
  if (!condition) throw new Error("Invalid recovery set");
}

async function readReferences() {
  const paths = new Set();
  const documents = new Set();
  for await (const line of createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
  })) {
    const row = JSON.parse(line);
    requireValid(
      Array.isArray(row) &&
        row.length === 4 &&
        row.every((v) => typeof v === "string"),
    );
    const [clinic, claim, document, path] = row;
    const prefix = [clinic, claim, document];
    requireValid(prefix.every((id) => uuid.test(id)));
    const file = path.split("/").at(-1);
    requireValid(path === [...prefix, file].join("/"));
    requireValid(
      uuid.test(file.slice(0, -4)) && /\.(pdf|jpg|png)$/i.test(file),
    );
    requireValid(!documents.has(document.toLowerCase()));
    documents.add(document.toLowerCase());
    paths.add(path);
  }
  // An empty bucket cannot demonstrate private document recovery.
  requireValid(paths.size > 0);
  return paths;
}

async function checkInventory(directory, references, prefix = "") {
  const entries = await readdir(directory, { withFileTypes: true });
  requireValid(entries.length > 0);
  for (const entry of entries) {
    const name = prefix + entry.name;
    if (entry.isDirectory()) {
      requireValid(uuid.test(entry.name) && name.split("/").length <= 3);
      await checkInventory(join(directory, entry.name), references, name + "/");
    } else {
      requireValid(entry.isFile() && references.delete(name));
    }
  }
}

async function fileDigest(path, isDump = false) {
  const handle = await open(
    path,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const info = await handle.stat();
    requireValid(info.isFile() && info.nlink === 1 && info.size > 0);
    if (isDump) {
      const header = Buffer.alloc(5);
      await handle.read(header, 0, 5, 0);
      requireValid(header.equals(Buffer.from("PGDMP")) && info.size > 5);
    }
    const hash = createHash("sha256");
    const stream = handle.createReadStream({ start: 0, autoClose: false });
    for await (const chunk of stream) hash.update(chunk);
    const after = await handle.stat();
    requireValid(
      stream.bytesRead === info.size && after.ctimeMs === info.ctimeMs,
    );
    return hash.digest("hex");
  } finally {
    await handle.close();
  }
}

async function main() {
  const [mode, location, receipt] = process.argv.slice(2);
  requireValid(
    (mode === "record" && process.argv.length === 4) ||
      (mode === "verify" &&
        process.argv.length === 5 &&
        /^[a-f0-9]{64}$/.test(receipt)),
  );
  const root = resolve(location);
  const files = join(root, bucket);
  requireValid(
    (await lstat(root)).isDirectory() && (await lstat(files)).isDirectory(),
  );
  const rootEntries = (await readdir(root)).sort();
  requireValid(
    rootEntries.length === 2 &&
      rootEntries[0] === "database.dump" &&
      rootEntries[1] === bucket,
  );
  const refs = await readReferences();
  const missing = new Set(refs);
  await checkInventory(files, missing);
  requireValid(missing.size === 0);
  const hash = createHash("sha256");
  hash.update(
    JSON.stringify([
      "dentalflow-recovery-v1",
      bucket,
      await fileDigest(join(root, "database.dump"), true),
    ]),
  );
  // Read only names validated against the restored clinic, claim and document IDs.
  for (const path of [...refs].sort()) {
    hash.update(JSON.stringify([path, await fileDigest(join(files, path))]));
  }
  const actual = hash.digest("hex");
  if (mode === "record") {
    console.log(actual);
  } else {
    requireValid(receipt === actual);
    console.log(
      "Verified PostgreSQL archive and " +
        refs.size +
        " linked private documents.",
    );
  }
}

main().catch(() => {
  // Parse errors and filesystem errors can include the private row or file path.
  console.error(
    "Recovery set check failed. Review the archive, document references, files and trusted digest privately.",
  );
  process.exitCode = 1;
});
