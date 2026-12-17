import { createHmac } from "node:crypto";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { receiverUrl } from "../src/features/billing/lib/staging-receiver-evidence";

export async function checkStagingSigningSecret(
  secret: string,
  request = fetch,
) {
  if (!secret.trim()) throw new Error("Missing staging webhook secret.");

  // Deliberately omit the event ID. The shared receiver checks the HMAC
  // first, then rejects the missing ID before importing the database handler.
  const body = "{}";
  const signature = createHmac("sha256", secret).update(body).digest("hex");
  const invalidSignature =
    (signature[0] === "0" ? "1" : "0") + signature.slice(1);

  async function probe(value: string) {
    try {
      const response = await request(receiverUrl, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-razorpay-signature": value,
        },
        body,
        redirect: "error",
        signal: AbortSignal.timeout(15_000),
      });
      if (response.status !== 400) return null;
      const payload: unknown = await response.json();
      if (payload && typeof payload === "object" && "error" in payload) {
        return payload.error;
      }
    } catch {
      // Do not log response content, headers, or transport errors.
    }
    return null;
  }

  if ((await probe(invalidSignature)) !== "Invalid webhook signature.") {
    throw new Error("Staging receiver negative signature control failed.");
  }
  const result = await probe(signature);
  if (result === "Invalid webhook signature.") {
    throw new Error("Staging receiver signing secret does not match.");
  }
  if (result !== "Invalid webhook event ID.") {
    throw new Error("Staging receiver signature check is unverified.");
  }
  return "matched";
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  void checkStagingSigningSecret(process.env.RAZORPAY_WEBHOOK_SECRET ?? "")
    .then(() => {
      console.log("Staging signing secret matched; no event was submitted.");
    })
    .catch((error: unknown) => {
      console.error(
        error instanceof Error ? error.message : "Signature check failed.",
      );
      process.exitCode = 1;
    });
}
