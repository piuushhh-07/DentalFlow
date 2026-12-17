import { setupGuidance } from "../lib/setup-guidance";
import type { SetupStepId } from "../lib/setup-wizard";

export function SetupStepGuidance({ step }: { step: SetupStepId }) {
  const guidance = setupGuidance[step];
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 sm:p-5">
      <h3 className="font-semibold text-slate-900">{guidance.title}</h3>
      <ol className="mt-3 space-y-3">
        {guidance.instructions.map((instruction, index) => (
          <li key={instruction} className="flex items-start gap-3 text-sm">
            <span
              aria-hidden="true"
              className="flex size-6 shrink-0 items-center justify-center rounded-full bg-teal-100 font-semibold text-teal-900"
            >
              {index + 1}
            </span>
            <span className="leading-6 text-slate-700">{instruction}</span>
          </li>
        ))}
      </ol>
      <p className="mt-4 border-t border-slate-200 pt-3 text-sm leading-6 text-slate-600">
        {guidance.note}
      </p>
    </div>
  );
}
