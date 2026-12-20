import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const immutablePreviewPattern =
  /^https:\/\/dental-flow-[a-z0-9]{9}-piuushhh-07s-projects\.vercel\.app\/?$/;
const fullCommitPattern = /^[a-f0-9]{40}$/;
const clinicPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// This is an input binding, not a Vercel metadata lookup. The runbook
// requires independent review of the immutable deployment before dispatch.
export function validateStagingE2eTarget(
  env: Record<string, string | undefined>,
) {
  const reviewed = env.E2E_REVIEWED_DEPLOYMENT_URL ?? "";
  const configured = env.PLAYWRIGHT_BASE_URL ?? "";
  const sha = env.E2E_REVIEWED_DEPLOYMENT_SHA ?? "";
  if (
    !immutablePreviewPattern.test(reviewed) ||
    !immutablePreviewPattern.test(configured)
  ) {
    throw new Error("E2E requires the immutable reviewed Vercel Preview URL.");
  }

  const target = new URL(reviewed);
  if (
    new URL(configured).origin !== target.origin ||
    target.hostname !== env.E2E_ALLOWED_HOST
  ) {
    throw new Error(
      "E2E target does not match the reviewed Preview and allowlist.",
    );
  }
  if (!fullCommitPattern.test(sha) || sha !== env.GITHUB_SHA) {
    throw new Error(
      "E2E reviewed deployment revision must equal the workflow revision.",
    );
  }

  for (const name of [
    "VERCEL_AUTOMATION_BYPASS_SECRET",
    "E2E_OWNER_EMAIL",
    "E2E_OWNER_PASSWORD",
    "E2E_STAFF_EMAIL",
    "E2E_STAFF_PASSWORD",
    "E2E_TEST_CLINIC_ID",
  ]) {
    if (!env[name]?.trim()) {
      throw new Error(`Missing required E2E environment secret: ${name}`);
    }
  }
  if (!clinicPattern.test(env.E2E_TEST_CLINIC_ID!)) {
    throw new Error("E2E clinic ID must be a UUID.");
  }
  if (
    env.E2E_OWNER_EMAIL!.trim().toLowerCase() ===
    env.E2E_STAFF_EMAIL!.trim().toLowerCase()
  ) {
    throw new Error(
      "E2E requires distinct synthetic OWNER and STAFF accounts.",
    );
  }
  if (
    env.E2E_ALLOW_RESOURCE_MUTATIONS === "1" &&
    (env.E2E_RESOURCE_TEST_CLINIC_ID !== env.E2E_TEST_CLINIC_ID ||
      env.E2E_RESOURCE_TEST_ALLOWED_HOST !== target.hostname)
  ) {
    throw new Error(
      "Resource mutation target must match the dedicated synthetic E2E clinic and host.",
    );
  }
  return sha;
}

if (
  process.argv[1] &&
  fileURLToPath(import.meta.url) === resolve(process.argv[1])
) {
  try {
    const sha = validateStagingE2eTarget(process.env);
    console.log(`Verified isolation inputs for reviewed E2E revision ${sha}.`);
    console.log(
      "Deployment metadata and runtime isolation require independent evidence.",
    );
  } catch (error) {
    console.error(
      error instanceof Error ? error.message : "E2E target validation failed.",
    );
    process.exitCode = 1;
  }
}
