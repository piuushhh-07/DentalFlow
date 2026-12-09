"use client";

import { useState, type FormEvent } from "react";

const fieldClass =
  "mt-2 min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-3 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600";

export function SalesEnquiryForm() {
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    setPending(true);
    setResult("");
    try {
      const response = await fetch("/api/public/sales-enquiry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: values.get("name"),
          clinic: values.get("clinic"),
          email: values.get("email"),
          purpose: values.get("purpose"),
          website: values.get("website"),
          consent: values.get("consent") === "on",
        }),
      });
      const body: { result?: string } = await response.json();
      if (response.status === 202 && body.result === "accepted") {
        setResult("Your enquiry has been accepted for delivery.");
        form.reset();
      } else if (response.status === 429) {
        setResult("Enquiry limit reached. Please try again later.");
      } else if (body.result === "uncertain") {
        setResult(
          "Delivery could not be confirmed. Avoid resubmitting immediately.",
        );
      } else {
        setResult(
          "Unable to submit the enquiry. Check your details or try later.",
        );
      }
    } catch {
      setResult(
        "Delivery could not be confirmed. Avoid resubmitting immediately.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="mt-8 space-y-5" onSubmit={submit}>
      <label className="block text-sm font-medium">
        Contact name
        <input className={fieldClass} maxLength={100} name="name" required />
      </label>
      <label className="block text-sm font-medium">
        Clinic name
        <input className={fieldClass} maxLength={100} name="clinic" required />
      </label>
      <label className="block text-sm font-medium">
        Business email
        <input
          className={fieldClass}
          maxLength={254}
          name="email"
          required
          type="email"
        />
      </label>
      <label className="block text-sm font-medium">
        Enquiry type
        <select className={fieldClass} name="purpose" required>
          <option value="demo">Request a demo</option>
          <option value="pricing">Discuss pricing</option>
          <option value="business">Business enquiry</option>
        </select>
      </label>
      <div aria-hidden="true" hidden>
        <input autoComplete="off" name="website" tabIndex={-1} />
      </div>
      <label className="flex items-start gap-3 text-sm leading-6">
        <input
          className="mt-1 size-5 shrink-0"
          name="consent"
          required
          type="checkbox"
        />
        <span>I agree to be contacted about this business enquiry.</span>
      </label>
      <button
        className="min-h-11 w-full rounded-xl bg-teal-700 px-5 text-sm font-semibold text-white disabled:opacity-50 sm:w-auto"
        disabled={pending}
        type="submit"
      >
        {pending ? "Submitting..." : "Send enquiry"}
      </button>
      <p aria-live="polite" className="text-sm text-slate-700">
        {result}
      </p>
    </form>
  );
}
