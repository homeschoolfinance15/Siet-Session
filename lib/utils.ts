import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { DEFAULT_TIME_ZONE } from "@/lib/org-defaults";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** "HH:mm" -> minutes since midnight, or null if invalid. */
export function timeToMinutes(t: string | null | undefined): number | null {
  if (!t) return null;
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(t);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function durationMinutes(start: string, end: string): number | null {
  const s = timeToMinutes(start);
  const e = timeToMinutes(end);
  if (s == null || e == null) return null;
  return e - s;
}

/** "14:05" -> "2:05 PM" */
export function formatTime12(t: string | null | undefined): string {
  const mins = timeToMinutes(t);
  if (mins == null) return "";
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

/** Date stored as @db.Date (UTC midnight) -> "YYYY-MM-DD" */
export function toISODate(d: Date | string | null | undefined): string {
  if (!d) return "";
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toISOString().slice(0, 10);
}

/** "YYYY-MM-DD" -> Date at UTC midnight (for @db.Date columns) */
export function fromISODate(s: string): Date {
  return new Date(`${s}T00:00:00.000Z`);
}

/** "YYYY-MM-DD" -> "MM/DD/YYYY" (US form style) */
export function formatDateUS(d: Date | string | null | undefined): string {
  const iso = toISODate(d);
  if (!iso) return "";
  const [y, m, day] = iso.split("-");
  return `${m}/${day}/${y}`;
}

/** Today's date as "YYYY-MM-DD" in the organization's time zone (Settings). */
export function todayISO(timeZone = DEFAULT_TIME_ZONE): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  return parts; // en-CA gives YYYY-MM-DD
}

export function formatDateTime(d: Date | string, timeZone = DEFAULT_TIME_ZONE): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(typeof d === "string" ? new Date(d) : d);
}

/** A child's IEP mandate as stored: direct, plus indirect when they have it. */
export type Mandate = {
  mandateFrequency: number | null;
  mandateMinutes: number | null;
  indirectFrequency: number | null;
  indirectMinutes: number | null;
};

export function mandateLabel(m: Mandate): string {
  const part = (freq: number | null, minutes: number | null) => (freq || minutes ? `${freq ?? "__"} x ${minutes ?? "__"} min / wk` : "");
  const direct = part(m.mandateFrequency, m.mandateMinutes);
  const indirect = part(m.indirectFrequency, m.indirectMinutes);
  if (!indirect) return direct;
  return [direct && `Direct ${direct}`, `Indirect ${indirect}`].filter(Boolean).join(" · ");
}

/** The mandate a session counts against. Indirect sessions fall back to the main mandate if the child has no indirect one. */
export function mandateForType(m: Mandate, type: "direct" | "indirect" | null): { frequency: number | null; minutes: number | null } {
  if (type === "indirect" && m.indirectFrequency) return { frequency: m.indirectFrequency, minutes: m.indirectMinutes };
  return { frequency: m.mandateFrequency, minutes: m.mandateMinutes };
}

/** 7.5 -> "7.5 hours", 1 -> "1 hour" (at most 2 decimals) */
export function formatHours(hours: number): string {
  const h = Math.round(hours * 100) / 100;
  return `${h} hour${h === 1 ? "" : "s"}`;
}

export function fullName(c: { firstName: string; lastName: string }) {
  return `${c.firstName} ${c.lastName}`;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/** Safe file-name component */
export function slugifyFilePart(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9-]+/g, "")
    .slice(0, 40) || "Child";
}

/** The moment `n` days before now. */
export function daysAgo(n: number): Date {
  return new Date(Date.now() - n * 24 * 3600 * 1000);
}
