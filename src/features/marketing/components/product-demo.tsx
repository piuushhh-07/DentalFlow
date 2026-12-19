"use client";

import { useEffect, useRef, useState } from "react";

import { demoStepIndex, demoSteps } from "../lib/product-demo";

export function ProductDemo() {
  const [index, setIndex] = useState(0);
  const step = demoSteps[index];
  const previousIndex = useRef(index);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (previousIndex.current !== index) {
      previousIndex.current = index;
      heading.current?.focus();
      heading.current?.scrollIntoView({ block: "start" });
    }
  }, [index]);

  return (
    <div className="mt-8 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-950 p-5 text-white">
        <p className="font-semibold">Example clinic workspace</p>
        <p className="text-xs text-teal-200">Fictional data only</p>
      </div>
      <div className="grid min-w-0 lg:grid-cols-[220px_minmax(0,1fr)]">
        <nav
          aria-label="Demo workflows"
          className="flex flex-wrap gap-2 bg-slate-50 p-3 sm:p-4 lg:flex-col"
        >
          {demoSteps.map((item, position) => (
            <button
              aria-pressed={position === index}
              className={
                position === index
                  ? "min-h-11 rounded-lg bg-teal-100 px-3 text-left text-sm font-semibold text-teal-900"
                  : "min-h-11 rounded-lg px-3 text-left text-sm text-slate-700 hover:bg-slate-200"
              }
              key={item.id}
              onClick={() => setIndex(position)}
              type="button"
            >
              {item.title}
            </button>
          ))}
        </nav>
        <section className="min-w-0 p-4 sm:p-8">
          <p id="demo-progress" className="text-xs font-semibold text-teal-800">
            Step {index + 1} of {demoSteps.length}
          </p>
          <div>
            <h2
              ref={heading}
              tabIndex={-1}
              aria-describedby="demo-progress"
              className="mt-3 scroll-mt-28 text-2xl font-semibold focus-visible:ring-2 focus-visible:ring-teal-700"
            >
              {step.title}
            </h2>
            <p className="mt-3 text-sm leading-6 text-slate-600">
              {step.description}
            </p>
          </div>
          <div
            key={step.id}
            aria-label="Scrollable fictional clinic table"
            className="mt-6 overflow-x-auto rounded-xl border border-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
            role="region"
            tabIndex={0}
          >
            <table className="w-full min-w-max text-left text-sm">
              <caption className="sr-only">Fictional {step.title} data</caption>
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  {step.columns.map((column) => (
                    <th
                      className="px-4 py-3 font-medium"
                      key={column}
                      scope="col"
                    >
                      {column}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {step.rows.map((row) => (
                  <tr className="border-t border-slate-200" key={row[0]}>
                    {row.map((value, position) => (
                      <td className="px-4 py-3" key={step.columns[position]}>
                        {value}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-5 rounded-xl bg-teal-50 p-4 text-sm text-teal-900">
            {step.takeaway}
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <button
              className="min-h-11 rounded-lg border border-slate-300 px-4 text-sm font-medium disabled:opacity-40"
              disabled={index === 0}
              onClick={() => setIndex((value) => demoStepIndex(value, -1))}
              type="button"
            >
              Previous
            </button>
            {index < demoSteps.length - 1 ? (
              <button
                className="min-h-11 rounded-lg bg-teal-700 px-4 text-sm font-medium text-white"
                onClick={() => setIndex((value) => demoStepIndex(value, 1))}
                type="button"
              >
                Next workflow
              </button>
            ) : (
              <button
                className="min-h-11 rounded-lg bg-teal-700 px-4 text-sm font-medium text-white"
                onClick={() => setIndex(0)}
                type="button"
              >
                Restart tour
              </button>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
