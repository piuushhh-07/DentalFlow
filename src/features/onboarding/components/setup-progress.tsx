import { CheckCircle2, Circle, PartyPopper } from "lucide-react";

import type { setupWizard } from "@/features/onboarding/lib/setup-wizard";

export function SetupProgress({
  progress,
}: Readonly<{ progress: ReturnType<typeof setupWizard> }>) {
  const { completed, total, essentials, nextAction } = progress;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <p className="font-semibold text-slate-800">
          {completed} of {total} essentials complete
        </p>
        <ul className="flex flex-wrap gap-x-4 gap-y-1">
          {essentials.map(({ title, done }) => {
            const Icon = done ? CheckCircle2 : Circle;
            return (
              <li
                key={title}
                className="flex items-center gap-1.5 text-slate-700"
              >
                <Icon
                  aria-hidden="true"
                  className={
                    done ? "size-4 text-teal-700" : "size-4 text-slate-500"
                  }
                />
                {title}
                <span className="sr-only">{done ? " active" : " needed"}</span>
              </li>
            );
          })}
        </ul>
      </div>
      <progress
        aria-label="Clinic setup essentials"
        className="block h-2 w-full accent-teal-700"
        max={total}
        value={completed}
      />
      <p className="text-sm text-slate-600">
        {progress.optionalCompleted} of {progress.optionalTotal} optional steps
        complete. Optional steps never block access to your workspace.
      </p>
      <p
        role="status"
        className="flex items-start gap-2 rounded-xl bg-teal-100/70 px-4 py-3 text-sm leading-6 text-teal-950"
      >
        {nextAction ? (
          <span>
            <strong>{nextAction}.</strong> Your progress updates automatically
            when you save.
          </span>
        ) : (
          <>
            <PartyPopper
              aria-hidden="true"
              className="mt-0.5 size-5 shrink-0 text-teal-800"
            />
            <span>
              <strong>Clinic setup complete!</strong> Your calendar is ready.
              You can return to the guide anytime.
            </span>
          </>
        )}
      </p>
    </div>
  );
}
