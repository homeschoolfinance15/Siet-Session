import { formatDateUS, fromISODate, toISODate } from "@/lib/utils";

/**
 * The agency the DOE SEIT Service Form is filed under, as printed on the client's form.
 * Change it here if the form should name a different provider.
 */
export const SERVICE_FORM_PROVIDER = { name: "Nata’s Kids, Inc.", preschoolCode: "C- 476" };

/** A printable stretch of sessions: a month ("2026-12") or a Monday–Sunday week (its Monday, "2026-12-21"). */
export type ServicePeriod = { kind: "month" | "week"; value: string; from: string; to: string; label: string };

function addDays(iso: string, n: number) {
  const d = fromISODate(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return toISODate(d);
}

const mondayOf = (iso: string) => addDays(iso, -((fromISODate(iso).getUTCDay() + 6) % 7));

/** Parses the `period` query value; null when it isn't a real month or date. Any day of a week selects that week. */
export function parseServicePeriod(value: string | null | undefined): ServicePeriod | null {
  if (!value || !/^\d{4}-\d{2}(-\d{2})?$/.test(value)) return null;
  const isMonth = value.length === 7;
  const day = isMonth ? `${value}-01` : value;
  const date = fromISODate(day);
  if (isNaN(date.getTime()) || toISODate(date) !== day) return null;
  if (isMonth) {
    const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0));
    const label = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", year: "numeric" }).format(date);
    return { kind: "month", value, from: day, to: toISODate(last), label };
  }
  const from = mondayOf(day);
  const to = addDays(from, 6);
  return { kind: "week", value: from, from, to, label: `${formatDateUS(from)} – ${formatDateUS(to)}` };
}

export type PeriodOption = { value: string; label: string; signed: number; unsigned: number };

/** Months and weeks that have sessions, newest first. Replaced versions of amended notes aren't counted. */
export function servicePeriodOptions(
  sessions: { sessionDate: Date; status: "DRAFT" | "SIGNED"; supersededAt: Date | null }[],
): { months: PeriodOption[]; weeks: PeriodOption[] } {
  const months = new Map<string, PeriodOption>();
  const weeks = new Map<string, PeriodOption>();
  for (const s of sessions) {
    if (s.supersededAt) continue;
    const iso = toISODate(s.sessionDate);
    for (const [map, key] of [[months, iso.slice(0, 7)], [weeks, mondayOf(iso)]] as const) {
      let o = map.get(key);
      if (!o) map.set(key, (o = { value: key, label: parseServicePeriod(key)!.label, signed: 0, unsigned: 0 }));
      if (s.status === "SIGNED") o.signed++;
      else o.unsigned++;
    }
  }
  const newestFirst = (m: Map<string, PeriodOption>) => [...m.values()].sort((a, b) => b.value.localeCompare(a.value));
  return { months: newestFirst(months), weeks: newestFirst(weeks) };
}
