import { notFound, redirect } from "next/navigation";

import { OperatorSignIn } from "@/features/platform-admin/components/operator-sign-in";
import { platformAdminIds } from "@/features/platform-admin/lib/authorization";
import {
  createOperatorClient,
  readOperatorSession,
} from "@/features/platform-admin/lib/operator-session";

export const dynamic = "force-dynamic";

export default async function OperatorSignInPage({
  searchParams,
}: {
  searchParams: Promise<{ logout?: string }>;
}) {
  if (!platformAdminIds(process.env).length) notFound();
  const client = await createOperatorClient();
  const session = await readOperatorSession(client).catch(() => null);
  if (session?.aal === "aal2") redirect(session.destination);
  const { logout } = await searchParams;
  return (
    <OperatorSignIn
      step={session?.factors.step ?? "password"}
      factors={session?.factors.step === "challenge" ? session.factors.ids : []}
      logoutUnconfirmed={logout === "unconfirmed"}
    />
  );
}
