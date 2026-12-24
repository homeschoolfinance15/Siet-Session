import { z } from "zod";
import { GOAL_AREAS } from "@/lib/schema/sessionNote";
import { todayISO } from "@/lib/utils";

const optionalInt = (min: number, max: number, msg: string) =>
  z
    .union([z.literal(""), z.coerce.number().int(msg).min(min, msg).max(max, msg)])
    .optional()
    .transform((v) => (v === "" || v === undefined ? null : v));

/** Times per week: halves (7.5) and other decimals are fine. Empty or 0 means none. */
const optionalFrequency = (msg: string) =>
  z
    .union([z.literal(""), z.coerce.number({ message: msg }).min(0, msg).max(60, msg)], { message: msg })
    .optional()
    .transform((v) => (v ? Math.round(v * 100) / 100 || null : null));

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
  mandateFrequency: optionalFrequency("Direct: times per week must be a number from 0 to 60, like 7.5"),
  mandateMinutes: optionalInt(5, 600, "Direct: minutes must be 5–600"),
  indirectFrequency: optionalFrequency("Indirect: times per week must be a number from 0 to 60, like 1.5"),
  indirectMinutes: optionalInt(5, 600, "Indirect: minutes must be 5–600"),
  notes: z.string().trim().max(5000).optional().transform((v) => v || null),
})
  .superRefine((d, ctx) => {
    if (d.indirectFrequency && !d.indirectMinutes) {
      ctx.addIssue({ code: "custom", path: ["indirectMinutes"], message: "Indirect: enter the minutes" });
    }
  })
  // No indirect time means no indirect mandate, whatever is left in the minutes box.
  .transform((d) => (d.indirectFrequency ? d : { ...d, indirectMinutes: null }));
export type ChildInput = z.infer<typeof childSchema>;

export const firstAttendSchema = z.object({
  firstSessionDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter the date of the first session")
    .refine((s) => {
      const d = new Date(`${s}T00:00:00Z`);
      return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s && d.getUTCFullYear() >= 2000;
    }, "Enter a valid date")
    .refine((s) => s <= todayISO(), "The first session date can't be in the future"),
});

export const goalSchema = z.object({
  area: z.enum(GOAL_AREAS, { message: "Choose a goal area" }),
  text: z.string().trim().min(3, "Enter the goal / objective").max(2000),
});

export const documentCategorySchema = z.enum(["IEP", "MANDATE", "EVALUATION", "PULL_OUT_CONSENT", "OTHER"]);
