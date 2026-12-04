import { z } from "zod";
import { GOAL_AREAS } from "@/lib/schema/sessionNote";

const optionalInt = (min: number, max: number, msg: string) =>
  z
    .union([z.literal(""), z.coerce.number().int(msg).min(min, msg).max(max, msg)])
    .optional()
    .transform((v) => (v === "" || v === undefined ? null : v));

export const childSchema = z.object({
  firstName: z.string().trim().min(1, "Enter a first name").max(80),
  lastName: z.string().trim().min(1, "Enter a last name").max(80),
  nycId: z
    .string()
    .trim()
    .min(1, "Enter the NYC ID #")
    .max(20)
    .regex(/^[A-Za-z0-9-]+$/, "Use letters and numbers only"),
  dob: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date")
    .refine((s) => {
      const d = new Date(`${s}T00:00:00Z`);
      return !isNaN(d.getTime()) && d < new Date() && d.getUTCFullYear() > 1990;
    }, "Enter a valid date of birth"),
  site: z.string().trim().max(160).optional().transform((v) => v || null),
  mandateFrequency: optionalInt(1, 14, "Sessions per week must be 1–14"),
  mandateMinutes: optionalInt(5, 600, "Minutes must be 5–600"),
  notes: z.string().trim().max(5000).optional().transform((v) => v || null),
});
export type ChildInput = z.infer<typeof childSchema>;

export const goalSchema = z.object({
  area: z.enum(GOAL_AREAS, { message: "Choose a goal area" }),
  text: z.string().trim().min(3, "Enter the goal / objective").max(2000),
});

export const documentCategorySchema = z.enum(["IEP", "MANDATE", "EVALUATION", "OTHER"]);
