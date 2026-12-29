import { z } from "zod";
export const passwordSchema = z
  .string()
  .min(12, "Use at least 12 characters.")
  .max(128);
export const emailSchema = z.email().max(254);
export const signupSchema = z
  .object({
    email: emailSchema,
    password: passwordSchema,
    confirm: z.string(),
    name: z.string().trim().min(2).max(100),
    terms: z.literal("on"),
  })
  .refine((v) => v.password === v.confirm, {
    message: "Passwords must match.",
    path: ["confirm"],
  });
