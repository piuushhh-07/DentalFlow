import assert from "node:assert/strict";
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

type Scope = {
  bucket: string;
  clinicId: string;
  claimId: string;
  id: string;
  path: string;
};

// Disposable integration fixture only. The ephemeral key and trusted digest
// stay outside Storage and the archive. No hosted recovery keys are used.
export async function withSyntheticDocumentBackup(
  scope: Scope,
  source: Buffer,
  rehearse: (
    readBackup: () => Promise<Buffer>,
    checksum: string,
  ) => Promise<void>,
) {
  assert.equal(process.env.DENTALFLOW_TEST_LOCAL, "true");
  assert.equal(scope.bucket, "dentalflow-insurance-private");
  assert.ok(
    scope.path.startsWith(`${scope.clinicId}/${scope.claimId}/${scope.id}/`),
  );
  assert.ok(
    source.equals(Buffer.from("%PDF-1.4\n% synthetic test fixture\n%%EOF")),
    "Only the synthetic PDF fixture can be archived",
  );
  const digest = (bytes: Buffer) =>
    createHash("sha256").update(bytes).digest("hex");
  const checksum = digest(source);
  const key = randomBytes(32);
  const iv = randomBytes(12);
  const binding = (target: Scope) =>
    Buffer.from(
      JSON.stringify([
        target.bucket,
        target.clinicId,
        target.claimId,
        target.id,
        target.path,
        source.length,
        checksum,
      ]),
    );
  const dir = await mkdtemp(join(tmpdir(), "dentalflow-synthetic-"));
  const file = join(dir, "object.enc");
  try {
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    cipher.setAAD(binding(scope));
    const encrypted = Buffer.concat([cipher.update(source), cipher.final()]);
    const tag = cipher.getAuthTag();
    await writeFile(file, encrypted, { flag: "wx", mode: 0o600 });

    const verify = (target: Scope, copy: Buffer) => {
      const decipher = createDecipheriv("aes-256-gcm", key, iv);
      decipher.setAAD(binding(target));
      decipher.setAuthTag(tag);
      let bytes: Buffer;
      try {
        bytes = Buffer.concat([decipher.update(copy), decipher.final()]);
      } catch {
        throw new Error("Synthetic document authentication failed");
      }
      assert.ok(bytes.length === source.length && digest(bytes) === checksum);
      return bytes;
    };
    const readBackup = async () => verify(scope, await readFile(file));

    // Check the independent copy and exercise rejection before deleting even
    // the disposable source. No caller can request a different destination.
    assert.ok((await readBackup()).equals(source));
    const damaged = await readFile(file);
    damaged[0] ^= 1;
    assert.throws(() => verify(scope, damaged), /authentication failed/);
    assert.throws(
      () => verify(scope, encrypted.subarray(1)),
      /authentication failed/,
    );
    for (const field of [
      "bucket",
      "clinicId",
      "claimId",
      "id",
      "path",
    ] as const) {
      assert.throws(
        () => verify({ ...scope, [field]: "unrelated" }, encrypted),
        /authentication failed/,
      );
    }
    source.fill(0);
    await rehearse(readBackup, checksum);
  } finally {
    key.fill(0);
    await rm(dir, { recursive: true, force: true });
  }
}
