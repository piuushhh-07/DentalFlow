import type { ReactNode } from "react";
import { CalendarDays, HeartHandshake, ShieldCheck, Users } from "lucide-react";

const features = [
  { icon: CalendarDays, label: "Appointments and daily schedules" },
  { icon: Users, label: "Patient records and clinic workflows" },
  { icon: ShieldCheck, label: "Role-based access for your team" },
];

export function AuthShell({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <main className="min-h-svh bg-slate-50 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <aside className="relative hidden min-h-svh flex-col justify-between overflow-hidden bg-slate-950 p-12 text-white lg:flex xl:p-16">
        <div className="absolute inset-0 bg-gradient-to-br from-teal-950 via-slate-950 to-slate-900" />
        <div className="relative flex items-center gap-3">
          <span className="grid size-12 place-items-center rounded-2xl bg-teal-600">
            <HeartHandshake aria-hidden="true" className="size-6" />
          </span>
          <span className="text-xl font-semibold tracking-tight">
            DentalFlow
          </span>
        </div>
        <div className="relative max-w-md space-y-8">
          <div className="space-y-4">
            <p className="text-xs font-semibold uppercase tracking-widest text-teal-300">
              Dental practice management
            </p>
            <h2 className="text-4xl font-semibold leading-tight tracking-tight xl:text-5xl">
              More time for care. Less time managing it.
            </h2>
            <p className="text-base leading-7 text-slate-300">
              One workspace for the everyday work of your dental clinic.
            </p>
          </div>
          <ul className="space-y-4">
            {features.map(({ icon: Icon, label }) => (
              <li key={label} className="flex items-center gap-3 text-sm">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-white/10 text-teal-200">
                  <Icon aria-hidden="true" className="size-4" />
                </span>
                {label}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-slate-400">
          DentalFlow · Built for dental teams
        </p>
      </aside>
      <section className="flex min-h-svh items-center justify-center px-5 py-10 sm:px-8">
        <div className="w-full max-w-[440px]">
          <div className="mb-8 space-y-3">
            <div className="mb-8 flex items-center gap-2 lg:hidden">
              <span className="grid size-10 place-items-center rounded-xl bg-teal-700 text-white">
                <HeartHandshake aria-hidden="true" className="size-5" />
              </span>
              <span className="text-lg font-bold text-slate-900">
                DentalFlow
              </span>
            </div>
            <p className="text-xs font-semibold uppercase tracking-widest text-teal-800">
              Clinic workspace
            </p>
            <h1 className="text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
              {title}
            </h1>
            <p className="text-sm leading-6 text-slate-600">{description}</p>
          </div>
          {children}
        </div>
      </section>
    </main>
  );
}
