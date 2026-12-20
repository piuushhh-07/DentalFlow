import { randomUUID } from "node:crypto";
import { lstat, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  runProductionHealthChecks,
  verifiedProductionOrigin,
} from "./production-health-monitor.mjs";

const MAX_AGE_MS = 10 * 60_000;
const MAX_HEARTBEAT_BYTES = 128;

function validTime(value) {
  return Number.isSafeInteger(value) && value > 0;
}

function requireAbsolutePath(path) {
  if (typeof path !== "string" || !isAbsolute(path)) {
    throw new Error("Heartbeat file must use an absolute path.");
  }
}

export function classifyHeartbeat(body, now = Date.now()) {
  if (
    !validTime(now) ||
    !body ||
    Array.isArray(body) ||
    typeof body !== "object" ||
    Object.keys(body).length !== 2 ||
    body.version !== 1 ||
    !validTime(body.completedAt) ||
    body.completedAt > now
  ) {
    return "invalid";
  }
  return now - body.completedAt > MAX_AGE_MS ? "stale" : "healthy";
}

// Only a complete, successful probe may advance the heartbeat. An interrupted
// write must not leave a partially written marker presenting as fresh.
export async function recordHealthHeartbeat({ path, probe, clock = Date.now }) {
  requireAbsolutePath(path);
  await probe();
  const completedAt = clock();
  if (!validTime(completedAt)) {
    throw new Error("Heartbeat clock is invalid.");
  }
  const temporary = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, JSON.stringify({ version: 1, completedAt }), {
      flag: "wx",
      mode: 0o600,
    });
    await rename(temporary, path);
  } finally {
    await unlink(temporary).catch(() => {});
  }
}

export async function inspectHealthHeartbeat({ path, now = Date.now() }) {
  requireAbsolutePath(path);
  try {
    const stat = await lstat(path);
    if (!stat.isFile() || stat.size > MAX_HEARTBEAT_BYTES) return "invalid";
    return classifyHeartbeat(JSON.parse(await readFile(path, "utf8")), now);
  } catch (error) {
    return error?.code === "ENOENT" ? "missing" : "invalid";
  }
}

if (
  process.argv[1] &&
  fileURLToPath(import.meta.url) === resolve(process.argv[1])
) {
  const action = process.argv[2];
  const path = process.env.DENTALFLOW_HEARTBEAT_FILE;
  try {
    if (action === "probe") {
      await recordHealthHeartbeat({
        path,
        probe: () =>
          runProductionHealthChecks({
            baseUrl: verifiedProductionOrigin(process.env.PRODUCTION_BASE_URL),
            log: () => {},
          }),
      });
      console.log("Independent production probe: healthy");
    } else if (action === "watch") {
      const result = await inspectHealthHeartbeat({ path });
      console.log(`Independent production heartbeat: ${result}`);
      if (result !== "healthy") process.exitCode = 1;
    } else {
      throw new Error("Invalid heartbeat action.");
    }
  } catch {
    // Never publish the local path, credentials or provider details.
    console.error("Independent production heartbeat: operation_failed");
    process.exitCode = 1;
  }
}
