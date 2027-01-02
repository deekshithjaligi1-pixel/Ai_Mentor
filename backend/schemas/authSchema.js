import { z } from "zod";

export const normalizeEmail = (email) => (typeof email === "string" ? email.trim() : email);

export const emailSchema = z
  .string()
  .trim()
  .refine((email) => !/\s/.test(email), "Email must not contain whitespace")
  .email("Invalid email format");

export const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters long")
  .regex(/[A-Z]/, "Password must contain at least one uppercase letter")
  .regex(/[a-z]/, "Password must contain at least one lowercase letter")
  .regex(/[0-9]/, "Password must contain at least one number")
  .regex(/[!@#$%^&*(),.?":{}|<>]/, "Password must contain at least one special character");

export const registerSchema = z.object({
  firstName: z.string().trim().min(1, "First name is required").max(50, "First name too long"),
  lastName: z.string().trim().min(1, "Last name is required").max(50, "Last name too long"),
  name: z.string().trim().min(2, "Name must be at least 2 characters long"),
  email: emailSchema,
  password: passwordSchema,
});
export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Password is required"),
});
export const forgotPasswordSchema = z.object({
  email: emailSchema,
});
export const resetPasswordSchema = z.object({
  password: passwordSchema,
});
export const googleLoginSchema = z.object({
  idToken: z.string().trim().min(1, "ID token is required"),
});

export const updateSessionAliasSchema = z.object({
  alias: z
    .string({ error: "Alias must be a string or null" })
    .trim()
    .min(1, "Alias cannot be empty")
    .max(50, "Alias must be 50 characters or fewer")
    .nullable(),
});
