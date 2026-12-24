import type { Prisma } from "@prisma/client";
import { fromISODate, todayISO } from "@/lib/utils";

export type SessionFilterParams = {
  teacher?: string;
  child?: string;
  q?: string;
  from?: string;
  to?: string;
  range?: string;
  status?: string;
  stale?: string;
  archived?: string;
  page?: string;
};

export const SESSION_STATUS_FILTERS = [
  { value: "", label: "Any status" },
  { value: "DRAFT", label: "Draft" },
  { value: "SIGNED", label: "Signed (current)" },
  { value: "SUPERSEDED", label: "Superseded" },
] as const;

const isoDate = (s?: string) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : undefined);

function addDays(iso: string, n: number) {
  const d = fromISODate(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Resolve shortcut ranges into explicit from/to (session dates, inclusive). */
export function resolveDateRange(p: SessionFilterParams, timeZone: string): { from?: string; to?: string } {
  if (p.range === "week") {
    const today = todayISO(timeZone);
    const dow = fromISODate(today).getUTCDay();
    const monday = addDays(today, -((dow + 6) % 7));
    return { from: monday, to: addDays(monday, 6) };
  }
  if (p.range === "month") {
    const today = todayISO(timeZone);
    const first = `${today.slice(0, 8)}01`;
    const next = fromISODate(first);
    next.setUTCMonth(next.getUTCMonth() + 1);
    next.setUTCDate(0);
    return { from: first, to: next.toISOString().slice(0, 10) };
  }
  return { from: isoDate(p.from), to: isoDate(p.to) };
}

/** Admin-wide session filter → Prisma where. (Admins see everything; this only narrows.) */
export function sessionFilterWhere(p: SessionFilterParams, timeZone: string): Prisma.SessionWhereInput {
  const where: Prisma.SessionWhereInput = {};
  const and: Prisma.SessionWhereInput[] = [];
  if (p.archived !== "1") where.archivedAt = null;
  if (p.teacher) where.teacherId = p.teacher;
  if (p.child) where.childId = p.child;
  if (p.q?.trim()) {
    const q = p.q.trim();
    and.push({
      child: {
        OR: [
          { firstName: { contains: q, mode: "insensitive" } },
          { lastName: { contains: q, mode: "insensitive" } },
          { nycId: { contains: q } },
        ],
      },
    });
  }
  const { from, to } = resolveDateRange(p, timeZone);
  if (from || to) {
    where.sessionDate = { ...(from ? { gte: fromISODate(from) } : {}), ...(to ? { lte: fromISODate(to) } : {}) };
  }
  if (p.status === "DRAFT") where.status = "DRAFT";
  if (p.status === "SIGNED") Object.assign(where, { status: "SIGNED", supersededAt: null });
  if (p.status === "SUPERSEDED") where.supersededAt = { not: null };
  if (p.stale === "1") {
    where.status = "DRAFT";
    where.createdAt = { lt: new Date(Date.now() - 7 * 24 * 3600 * 1000) };
  }
  if (and.length) where.AND = and;
  return where;
}

export function filterQueryString(p: SessionFilterParams, overrides: Partial<SessionFilterParams> = {}) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...p, ...overrides })) if (v) sp.set(k, String(v));
  return sp.toString();
}
