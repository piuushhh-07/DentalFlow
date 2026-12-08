export const demoSteps = [
  {
    id: "dashboard",
    title: "Dashboard",
    description: "Start with an overview of your clinic's daily workload.",
    columns: ["Metric", "Example"],
    rows: [
      ["Appointments today", "3"],
      ["Patient records", "3"],
      ["Open treatment plans", "2"],
      ["Outstanding treatment balance", "₹2,500"],
    ],
    takeaway: "Review upcoming work and outstanding follow-ups in one place.",
  },
  {
    id: "patients",
    title: "Patients",
    description: "Explore example patient profiles and their visit history.",
    columns: ["Patient", "Last visit", "Next step"],
    rows: [
      ["Sample patient A", "Day 1", "Follow-up"],
      ["Sample patient B", "Day 2", "Treatment visit"],
      ["Sample patient C", "Day 3", "Recall"],
    ],
    takeaway: "Keep the patient's information and care history connected.",
  },
  {
    id: "appointments",
    title: "Appointments",
    description: "See how visits can be organised by dentist and chair.",
    columns: ["Time", "Patient", "Status"],
    rows: [
      ["09:30", "Sample patient A", "Confirmed"],
      ["11:00", "Sample patient B", "Scheduled"],
      ["14:00", "Sample patient C", "Scheduled"],
    ],
    takeaway: "Coordinate appointment schedules with clinic resources.",
  },
  {
    id: "treatments",
    title: "Treatment plans",
    description: "Review a fictional treatment plan and visit progress.",
    columns: ["Patient", "Plan", "Status"],
    rows: [
      ["Sample patient A", "Example plan 01", "In progress"],
      ["Sample patient B", "Example plan 02", "Planned"],
    ],
    takeaway: "Track treatment visits and organise the next follow-up.",
  },
  {
    id: "billing",
    title: "Patient billing",
    description: "Review illustrative recorded payments and balances.",
    columns: ["Patient", "Estimate", "Paid", "Balance"],
    rows: [
      ["Sample patient A", "₹3,000", "₹2,000", "₹1,000"],
      ["Sample patient B", "₹2,500", "₹1,000", "₹1,500"],
    ],
    takeaway: "Understand outstanding treatment balances without a payment.",
  },
] as const;

export function demoStepIndex(current: number, direction: -1 | 1) {
  if (
    !Number.isInteger(current) ||
    current < 0 ||
    current >= demoSteps.length
  ) {
    return 0;
  }
  return Math.max(0, Math.min(demoSteps.length - 1, current + direction));
}
