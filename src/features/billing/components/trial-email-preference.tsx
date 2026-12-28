"use client";

import { useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export function TrialEmailPreference({
  userId,
  enabled,
}: {
  userId: string;
  enabled: boolean;
}) {
  const [active, setActive] = useState(enabled);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function toggle() {
    setBusy(true);
    setMessage("");
    try {
      const { auth } = createSupabaseBrowserClient();
      const current = await auth.getUser();
      if (current.error || current.data.user?.id !== userId) throw new Error();
      const result = await auth.updateUser({
        data: { dentalflow_trial_emails: !active },
      });
      if (
        result.error ||
        result.data.user?.id !== userId ||
        result.data.user.user_metadata?.dentalflow_trial_emails !== !active
      )
        throw new Error();
      setActive(!active);
      setMessage("Preference saved.");
    } catch {
      setMessage("Could not confirm your preference. Refresh and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 text-sm">
      <h2 className="font-semibold">Optional trial emails</h2>
      <p className="my-2">
        Receive welcome and expiry reminders for clinics you own when email
        delivery is available. This account preference does not change payment,
        cancellation or scheduled charge notices.
      </p>
      <button
        type="button"
        className="button-secondary"
        onClick={toggle}
        disabled={busy}
      >
        {busy
          ? "Saving…"
          : active
            ? "Turn off trial emails"
            : "Turn on trial emails"}
      </button>
      <p role="status">{message}</p>
    </section>
  );
}
