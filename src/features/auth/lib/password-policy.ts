import { z } from "zod";

export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_BYTES = 72;

export const newPasswordSchema = z
  .object({
    password: z
      .string()
      .min(PASSWORD_MIN_LENGTH)
      .max(PASSWORD_MAX_BYTES)
      .refine(
        (password) => Buffer.byteLength(password, "utf8") <= PASSWORD_MAX_BYTES,
      ),
    confirmation: z.string().max(PASSWORD_MAX_BYTES),
  })
  .refine(({ password, confirmation }) => password === confirmation);
