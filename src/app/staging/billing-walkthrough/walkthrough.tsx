"use client";
import { useState } from "react";

type Plan = {
  code: string;
  displayName: string;
  interval: "MONTH" | "YEAR";
  amountMinor: number;
  patients: number;
};
type Stage =
  | "Choose a plan"
  | "Free trial"
  | "Trial expired"
  | "Checkout pending"
  | "Active"
  | "Cancellation scheduled"
  | "Cancelled";
const price = (p: Plan) => "₹" + (p.amountMinor / 100).toLocaleString("en-IN");

export function Walkthrough({ plans }: { plans: Plan[] }) {
  const [interval, setInterval] = useState<Plan["interval"]>("MONTH");
  const [stage, setStage] = useState<Stage>("Choose a plan");
  const [current, setCurrent] = useState<Plan>();
  const [pending, setPending] = useState<Plan>();
  const [history, setHistory] = useState<string[]>([]);
  function record(entry: string) {
    setHistory((prev) => [...prev, entry]);
  }
  return (
    <section className="space-y-5" aria-label="Subscription simulator">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 aria-live="polite" className="text-2xl font-semibold">
          {stage}
        </h2>
        <div className="flex gap-1 rounded-xl border bg-white p-1">
          {(["MONTH", "YEAR"] as const).map((i) => (
            <button
              key={i}
              aria-pressed={i === interval}
              onClick={() => setInterval(i)}
              className="rounded-lg px-4 py-2 text-sm aria-pressed:bg-teal-800 aria-pressed:text-white"
            >
              {i === "MONTH" ? "Monthly" : "Yearly"}
            </button>
          ))}
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {plans
          .filter((p) => p.interval === interval)
          .map((p) => (
            <article
              key={p.code}
              className="space-y-3 rounded-xl border bg-white p-5"
            >
              <h3 className="font-semibold">{p.displayName}</h3>
              <p>
                <strong className="text-2xl">{price(p)}</strong> /{" "}
                {interval === "MONTH" ? "month" : "year"}
              </p>
              <p className="text-sm text-slate-600">
                Up to {p.patients.toLocaleString("en-IN")} patients
              </p>
              {stage === "Choose a plan" && (
                <button
                  className="button-primary"
                  onClick={() => {
                    setCurrent(p);
                    setStage("Free trial");
                    record("Trial started without payment details.");
                  }}
                >
                  Start free trial
                </button>
              )}
              {stage === "Trial expired" && (
                <button
                  className="button-primary"
                  onClick={() => {
                    setCurrent(p);
                    setStage("Checkout pending");
                  }}
                >
                  Simulate checkout
                </button>
              )}
              {stage === "Active" && current?.code !== p.code && (
                <button
                  className="button-secondary"
                  onClick={() => setPending(p)}
                >
                  Schedule plan change
                </button>
              )}
            </article>
          ))}
      </div>
      {current && (
        <div
          className="space-y-3 rounded-xl border bg-white p-5"
          aria-live="polite"
        >
          <p className="font-semibold">
            {current.displayName} ·{" "}
            {current.interval === "MONTH" ? "Monthly" : "Yearly"}
          </p>
          <p className="text-sm">Sample patient records retained: 1</p>
          {stage === "Free trial" && (
            <>
              <p>7 days left. No payment details collected.</p>
              <button
                className="button-secondary"
                onClick={() => {
                  setStage("Trial expired");
                  record("Trial expired. No charge.");
                }}
              >
                Advance seven days
              </button>
            </>
          )}
          {stage === "Checkout pending" && (
            <>
              <p>Activation is waiting for payment confirmation.</p>
              <button
                className="button-primary"
                onClick={() => {
                  record("Simulated payment received · " + price(current));
                  setStage("Active");
                }}
              >
                Simulate verified payment
              </button>
            </>
          )}
          {stage === "Active" && (
            <div className="flex flex-wrap items-center gap-3">
              {pending && (
                <button
                  className="button-primary"
                  onClick={() => {
                    record(
                      "Plan changed to " +
                        pending.displayName +
                        " · " +
                        price(pending),
                    );
                    setCurrent(pending);
                    setPending(undefined);
                  }}
                >
                  Apply {pending.displayName} at renewal
                </button>
              )}
              <button
                className="button-secondary"
                onClick={() => {
                  setPending(undefined);
                  setStage("Cancellation scheduled");
                  record("Cancellation scheduled at period end.");
                }}
              >
                Cancel at period end
              </button>
            </div>
          )}
          {stage === "Cancellation scheduled" && (
            <button
              className="button-secondary"
              onClick={() => {
                setStage("Cancelled");
                record("Subscription ended.");
              }}
            >
              Advance to period end
            </button>
          )}
        </div>
      )}
      {history.length > 0 && (
        <section>
          <h3 className="font-semibold">Walkthrough history</h3>
          <ol className="mt-2 list-inside list-decimal space-y-1 text-sm text-slate-600">
            {history.map((entry, i) => (
              <li key={i}>{entry}</li>
            ))}
          </ol>
        </section>
      )}
    </section>
  );
}
