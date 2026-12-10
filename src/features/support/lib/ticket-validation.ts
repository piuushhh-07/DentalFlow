import { z } from "zod";

export const supportTicketInput = z
  .object({
    category: z.enum(["ACCOUNT", "SUBSCRIPTION", "WORKSPACE", "TECHNICAL"]),
    priority: z.enum(["NORMAL", "HIGH"]),
  })
  .strict();

export type SupportTicketInput = z.infer<typeof supportTicketInput>;
