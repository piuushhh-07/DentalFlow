import { z } from "zod";

const daySchema = z
  .object({
    day: z.enum(["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"]),
    closed: z.boolean(),
    open: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    close: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    breakStart: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
      .nullable(),
    breakEnd: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
      .nullable(),
  })
  .superRefine((value, context) => {
    if (value.closed) return;
    if (value.open >= value.close) {
      context.addIssue({
        code: "custom",
        path: ["close"],
        message: "Closing time must be after opening time.",
      });
    }
    if (Boolean(value.breakStart) !== Boolean(value.breakEnd)) {
      context.addIssue({
        code: "custom",
        path: ["breakEnd"],
        message: "Enter both break times or leave both empty.",
      });
    }
    if (value.breakStart && value.breakEnd) {
      if (
        value.breakStart >= value.breakEnd ||
        value.breakStart <= value.open ||
        value.breakEnd >= value.close
      ) {
        context.addIssue({
          code: "custom",
          path: ["breakStart"],
          message: "Break must be within clinic hours.",
        });
      }
    }
  });

export const clinicWorkingHoursSchema = z
  .array(daySchema)
  .length(7)
  .superRefine((days, context) => {
    if (new Set(days.map((day) => day.day)).size !== 7) {
      context.addIssue({
        code: "custom",
        message: "Each weekday must appear exactly once.",
      });
    }
  });

export type ClinicWorkingDay = z.infer<typeof daySchema>;

export function hasConfiguredWorkingHours(value: unknown): boolean {
  return clinicWorkingHoursSchema.safeParse(value).success;
}
