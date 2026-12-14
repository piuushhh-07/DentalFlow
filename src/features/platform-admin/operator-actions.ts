"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";

import { platformAdminIds } from "./lib/authorization";
import { operatorCookie, operatorLogin } from "./lib/operator-cookie";
import {
  createOperatorClient,
  readOperatorSession,
} from "./lib/operator-session";

const denied =
  "Unable to verify operator access. Check your credentials or contact the platform administrator.";
const retry =
  "Verification failed. Use the latest six-digit code or sign in again.";
const credentials = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(256),
});

async function endSession(
  client: Awaited<ReturnType<typeof createOperatorClient>>,
) {
  const result = await client.auth
    .signOut({ scope: "local" })
    .catch(() => null);
  // Clear only this operator's cookie chunks even if Auth is unavailable.
  const jar = await cookies();
  for (const { name } of jar.getAll()) {
    if (
      name === operatorCookie.name ||
      name.startsWith(operatorCookie.name + ".")
    ) {
      jar.set(name, "", {
        path: operatorCookie.path,
        maxAge: 0,
        httpOnly: true,
        secure: operatorCookie.secure,
        sameSite: "strict",
      });
    }
  }
  return Boolean(result && !result.error);
}

export async function signInOperator(_state: string, data: FormData) {
  const input = credentials.safeParse({
    email: data.get("email"),
    password: data.get("password"),
  });
  if (!input.success || !platformAdminIds(process.env).length) return denied;
  const client = await createOperatorClient(true);
  try {
    const auth = await client.auth.signInWithPassword(input.data);
    if (auth.error || !auth.data.user) return denied;
    const session = await readOperatorSession(client);
    if (!session || session.userId !== auth.data.user.id) {
      await endSession(client);
      return denied;
    }
  } catch {
    await endSession(client);
    return denied;
  }
  redirect(operatorLogin);
}

export async function enrollOperator() {
  try {
    const client = await createOperatorClient(true);
    const session = await readOperatorSession(client);
    if (session?.aal !== "aal1" || session.factors.step !== "enroll")
      return null;
    const result = await client.auth.mfa.enroll({
      factorType: "totp",
      issuer: "DentalFlow",
    });
    if (result.error || result.data.type !== "totp") return null;
    const { id, totp } = result.data;
    // This one-time response belongs only to the authenticated enrolling browser.
    return { id, qr: totp.qr_code, key: totp.secret };
  } catch {
    return null;
  }
}

export async function verifyOperator(_state: string, data: FormData) {
  const id = z.string().uuid().safeParse(data.get("factor"));
  const code = z
    .string()
    .trim()
    .regex(/^\d{6}$/)
    .safeParse(data.get("code"));
  if (!id.success || !code.success) return retry;
  const client = await createOperatorClient(true);
  let destination;
  try {
    const session = await readOperatorSession(client);
    if (session?.aal !== "aal1" || !session.factors.ids.includes(id.data))
      return retry;
    const proof = await client.auth.mfa.challengeAndVerify({
      factorId: id.data,
      code: code.data,
    });
    if (proof.error) return retry;
    const verified = await readOperatorSession(client);
    if (
      verified?.aal !== "aal2" ||
      verified.userId !== session.userId ||
      verified.factors.step !== "challenge" ||
      !verified.factors.ids.includes(id.data)
    ) {
      await endSession(client);
      return denied;
    }
    destination = verified.destination;
  } catch {
    return retry;
  }
  redirect(destination);
}

export async function signOutOperator() {
  const client = await createOperatorClient(true);
  const revoked = await endSession(client);
  redirect(revoked ? operatorLogin : operatorLogin + "?logout=unconfirmed");
}
