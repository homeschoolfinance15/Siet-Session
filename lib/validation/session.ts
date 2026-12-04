import { z } from "zod";
import { timeToMinutes } from "@/lib/utils";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter a valid time");

export const sessionHeaderSchema = z
  .object({
    sessionDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date")
      .refine((s) => !isNaN(new Date(`${s}T00:00:00Z`).getTime()), "Enter a valid date"),
    startTime: time,
    endTime: time,
    site: z.string().trim().max(160).optional().transform((v) => v || null),
  })
  .refine((d) => (timeToMinutes(d.endTime) ?? 0) > (timeToMinutes(d.startTime) ?? 0), {
    message: "End time must be after start time",
    path: ["endTime"],
  });
export type SessionHeaderInput = z.infer<typeof sessionHeaderSchema>;
