import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { expect, type Browser } from "@playwright/test";
import type { createPrismaClient } from "../../src/lib/db/prisma-client";
import { expectClinicDenial } from "../e2e/expect-clinic-denial";

// RFC 6238 for the disposable authenticator only. No secret or code is logged,
// saved to disk, included in an assertion, or sent to a third-party service.
function authenticatorCode(key: string) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = Array.from(key.replace(/=+$/, ""), (char) => {
    const index = alphabet.indexOf(char);
    if (index < 0) throw new Error("Invalid disposable setup key.");
    return index.toString(2).padStart(5, "0");
  }).join("");
  const secret = Buffer.from(
    (bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)),
  );
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const hash = createHmac("sha1", secret).update(counter).digest();
  const number = hash.readUInt32BE(hash[hash.length - 1] & 15) & 0x7fffffff;
  return String(number % 1000000).padStart(6, "0");
}

export async function exerciseOperatorSignIn(
  browser: Browser,
  db: ReturnType<typeof createPrismaClient>,
) {
  const {
    DENTALFLOW_TEST_OPERATOR_ID: userId,
    DENTALFLOW_TEST_OPERATOR_EMAIL: email,
    DENTALFLOW_TEST_OPERATOR_PASSWORD: password,
  } = process.env;
  if (!userId || email !== "browser-operator@example.com" || !password)
    throw new Error("Missing local operator.");
  const app = "http://127.0.0.1:3179";
  const overview = app + "/platform-admin";
  const login = overview + "/sign-in";
  const page = await browser.newPage({
    serviceWorkers: "block",
    viewport: { width: 375, height: 812 },
  });
  await page.route("**/*", (route) =>
    [app, "http://127.0.0.1:54321"].includes(
      new URL(route.request().url()).origin,
    )
      ? route.continue()
      : route.abort(),
  );
  async function signIn() {
    await page.goto(login);
    await page.getByLabel("Operator email").fill(email!);
    await page.getByLabel("Password", { exact: true }).fill(password!);
    await page.getByRole("button", { name: "Continue", exact: true }).click();
  }
  async function verify(key: string) {
    await page.getByLabel("Verification code").fill(authenticatorCode(key));
    await page.getByRole("button", { name: "Verify and continue" }).click();
    await expect(page).toHaveURL(overview, { timeout: 15_000 });
    await expect(
      page.getByRole("heading", { name: "Platform overview" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Billing notification operations" }),
    ).toBeVisible();
    await expect(page.getByText("Last completed scan")).toBeVisible();
  }

  // An allowlisted password with no live grant is insufficient.
  await signIn();
  await expect(
    page.getByText(/Unable to verify operator access/),
  ).toBeVisible();
  await db.platformOperatorGrant.create({ data: { userId, role: "VIEWER" } });
  await signIn();
  await expect(
    page.getByRole("heading", { name: "Set up your authenticator" }),
  ).toBeVisible();
  await expectClinicDenial(page, overview);
  await page.goto(login);
  await page.getByRole("button", { name: "Set up authenticator" }).click();
  await page.getByText("Enter a setup key instead").click();
  const key = await page.locator("code").innerText();
  const qr = page.getByRole("img", {
    name: "Scan to pair your operator account",
  });
  await expect
    .poll(() =>
      qr.evaluate((node) => (node as HTMLImageElement).naturalWidth > 0),
    )
    .toBe(true);
  await verify(key);
  const validCookies = (await page.context().cookies()).filter((c) =>
    c.name.startsWith("dentalflow-operator-auth"),
  );
  assert.ok(
    validCookies.length > 0 &&
      validCookies.every(
        (c) =>
          c.path === "/platform-admin" && c.httpOnly && c.sameSite === "Strict",
      ),
  );
  await page.goto(app + "/clinics");
  await expect(page).toHaveURL(app + "/login");
  await page.goto(overview);
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL(login);
  await expect(page.getByLabel("Operator email")).toBeVisible();
  await page.goto(overview);
  await expect(page).toHaveURL(login);
  await signIn();
  await expect(
    page.getByRole("heading", { name: "Verify your sign-in" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Set up authenticator" }),
  ).toHaveCount(0);
  // Use the next time step, never replay the enrollment code.
  await wait(31000 - (Date.now() % 30000));
  await verify(key);
  await db.platformOperatorGrant.update({
    where: { userId },
    data: { revokedAt: new Date() },
  });
  await expectClinicDenial(page, overview);
  for (const outcome of ["DENIED", "AUTHORIZED"]) {
    assert.ok(
      (await db.platformOperatorAudit.count({
        where: { actorUserId: userId, permission: "VIEW_OVERVIEW", outcome },
      })) > 0,
    );
  }
}
