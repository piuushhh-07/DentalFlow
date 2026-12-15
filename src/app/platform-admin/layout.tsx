import { cookies } from "next/headers";
import type { ReactNode } from "react";

import { platformAdminIds } from "@/features/platform-admin/lib/authorization";
import { operatorCookie } from "@/features/platform-admin/lib/operator-cookie";
import { signOutOperator } from "@/features/platform-admin/operator-actions";

export default async function OperatorLayout({
  children,
}: {
  children: ReactNode;
}) {
  const jar = await cookies();
  const showSignOut =
    platformAdminIds(process.env).length > 0 &&
    jar
      .getAll()
      .some(
        ({ name, value }) =>
          Boolean(value) &&
          (name === operatorCookie.name ||
            name.startsWith(operatorCookie.name + ".")),
      );

  // Keep the page slot stable when the session header changes. Otherwise
  // the sign-in form can remount and lose its submitted action state.
  return (
    <>
      {showSignOut && (
        <div className="border-b border-slate-800 bg-slate-950 text-white">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-5 py-2 sm:px-8">
            <span className="text-sm font-semibold">
              DentalFlow · Operator access
            </span>
            <form action={signOutOperator}>
              <button className="min-h-11 rounded-lg px-3 text-sm text-teal-200 hover:bg-slate-800 focus-visible:ring-2">
                Sign out
              </button>
            </form>
          </div>
        </div>
      )}
      {children}
    </>
  );
}
