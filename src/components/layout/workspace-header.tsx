import { Bell, HeartHandshake } from "lucide-react";
import Link from "next/link";

export function WorkspaceHeader({
  clinicId,
  notifications,
  signOut,
}: Readonly<{
  clinicId: string;
  notifications: boolean;
  signOut: () => Promise<void>;
}>) {
  return (
    <header className="sticky top-0 z-10 flex h-[68px] items-center justify-between border-b border-slate-200 bg-white/95 px-3 backdrop-blur sm:px-8 print:hidden">
      <Link
        aria-label="DentalFlow dashboard"
        className="flex items-center gap-2.5 lg:hidden"
        href={`/clinic/${clinicId}`}
      >
        <span className="grid size-9 place-items-center rounded-xl bg-teal-700 text-white">
          <HeartHandshake aria-hidden="true" className="size-[18px]" />
        </span>
        <span className="font-bold tracking-tight">DentalFlow</span>
      </Link>
      <div className="hidden items-center gap-2 text-sm text-slate-500 lg:flex">
        <span className="size-2 rounded-full bg-amber-400" />
        Clinic workspace
      </div>
      <span className="ml-auto hidden text-sm font-medium text-slate-600 sm:block">
        Care, continued.
      </span>
      {notifications && (
        <Link
          aria-label="Notifications"
          className="ml-auto inline-flex size-11 shrink-0 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 sm:ml-3"
          href={`/clinic/${clinicId}/notifications`}
        >
          <Bell aria-hidden="true" className="size-5" />
        </Link>
      )}
      <form
        action={signOut}
        className={notifications ? "ml-1 sm:ml-4" : "ml-auto sm:ml-4"}
      >
        <button
          className="min-h-11 whitespace-nowrap rounded-md px-2 text-sm font-medium text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          type="submit"
        >
          Sign out
        </button>
      </form>
    </header>
  );
}
