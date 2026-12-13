import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import type { SupabaseClient } from "@supabase/supabase-js";
import { prisma } from "@/lib/db/prisma";
import { withSyntheticDocumentBackup } from "./private-document-backup";
import { createSupabaseTestClient } from "./test-supabase-client";

// Called only for a document generated and verified by this integration run.
export async function rehearsePrivateDocumentRestore(
  clinicId: string,
  claimId: string,
  id: string,
  path: string,
  owner: SupabaseClient,
  otherClinic: SupabaseClient,
  anonymous: SupabaseClient,
) {
  const api = new URL(process.env.DENTALFLOW_TEST_SUPABASE_URL!);
  const db = new URL(process.env.DATABASE_URL!);
  const local = new Set(["localhost", "127.0.0.1", "[::1]"]);
  assert.equal(process.env.DENTALFLOW_TEST_LOCAL, "true");
  assert.ok(local.has(api.hostname) && local.has(db.hostname));
  const key = process.env.LOCAL_SUPABASE_SERVICE_ROLE_KEY;
  assert.ok(key, "Local recovery role is required");
  const bucket = "dentalflow-insurance-private";
  const recovery = createSupabaseTestClient(api.origin, key).storage.from(
    bucket,
  );
  const document = await prisma.insuranceDocument.findUniqueOrThrow({
    where: { id, clinicId, claimId },
  });
  assert.equal(document.storagePath, path);
  assert.ok(path.startsWith(`${clinicId}/${claimId}/${id}/`));
  const backup = await owner.storage.from(bucket).download(path);
  assert.equal(backup.error, null);
  assert.ok(backup.data);
  await withSyntheticDocumentBackup(
    { bucket, clinicId, claimId, id, path },
    Buffer.from(await backup.data.arrayBuffer()),
    async (readBackup, checksum) => {
      const started = performance.now();
      const removed = await recovery.remove([path]);
      assert.equal(removed.error, null);
      assert.equal(removed.data?.length, 1);
      const missing = await recovery.download(path);
      assert.ok(missing.error && !missing.data);
      assert.deepEqual(
        await prisma.insuranceDocument.findUniqueOrThrow({
          where: { id, clinicId, claimId },
        }),
        document,
      );
      const missingForOwner = await owner.storage.from(bucket).download(path);
      assert.ok(missingForOwner.error && !missingForOwner.data);
      await prisma.insuranceDocument.delete({
        where: { id, clinicId, claimId, storagePath: path },
      });
      assert.equal(
        await prisma.insuranceDocument.findUnique({ where: { id } }),
        null,
      );

      // The original object and application row are now absent. Re-read and
      // authenticate the runner's copy before any upload or metadata relink.
      const bytes = await readBackup();
      const uploaded = await recovery.upload(path, bytes, {
        contentType: "application/pdf",
        upsert: false,
      });
      assert.equal(uploaded.error, null);
      const recovered = await recovery.download(path);
      assert.equal(recovered.error, null);
      assert.ok(recovered.data);
      const recoveredBytes = Buffer.from(await recovered.data.arrayBuffer());
      assert.equal(recoveredBytes.length, bytes.length);
      assert.equal(
        createHash("sha256").update(recoveredBytes).digest("hex"),
        checksum,
      );
      assert.deepEqual(recoveredBytes, bytes);
      for (const client of [owner, otherClinic, anonymous]) {
        const unlinked = await client.storage.from(bucket).download(path);
        assert.ok(
          unlinked.error && !unlinked.data,
          "Unlinked restored bytes must remain private",
        );
      }
      assert.equal(document.extractionData, null);
      assert.equal(document.extractionIssues, null);
      const restored = await prisma.insuranceDocument.create({
        data: {
          ...document,
          extractionData: Prisma.DbNull,
          extractionIssues: Prisma.DbNull,
        },
      });
      assert.deepEqual(restored, document);
      const replacement = Buffer.concat([
        bytes,
        Buffer.from("\n% overwrite test"),
      ]);
      const duplicate = await recovery.upload(path, replacement, {
        contentType: "application/pdf",
        upsert: false,
      });
      assert.ok(
        duplicate.error,
        "Recovery must not overwrite an existing object",
      );
      for (const client of [owner, otherClinic, anonymous]) {
        const overwrite = await client.storage
          .from(bucket)
          .upload(path, replacement, {
            contentType: "application/pdf",
            upsert: true,
          });
        assert.ok(overwrite.error, "Recovered documents must reject upserts");
      }
      assert.deepEqual(
        await prisma.insuranceDocument.findUniqueOrThrow({
          where: { id, clinicId, claimId },
        }),
        document,
      );
      const read = await owner.storage.from(bucket).download(path);
      assert.equal(read.error, null);
      assert.ok(read.data);
      assert.deepEqual(Buffer.from(await read.data.arrayBuffer()), bytes);
      for (const client of [otherClinic, anonymous]) {
        const denied = await client.storage.from(bucket).download(path);
        assert.ok(denied.error && !denied.data);
      }
      console.log(
        "Private document recovery: synthetic PDF and access verified in %d ms",
        Math.ceil(performance.now() - started),
      );
    },
  );
}
