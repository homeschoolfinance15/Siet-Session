import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { ChevronLeft, ChevronRight, Filter } from "lucide-react";
import { db } from "@/lib/db";
import { getOrg } from "@/lib/org";
import { requireAdmin } from "@/lib/auth/dal";
import { AUDIT_ACTIONS } from "@/lib/audit";
import { PageHeader, EmptyState } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";
import { formatDateTime, fromISODate } from "@/lib/utils";

export const metadata = { title: "Audit log" };
const PAGE_SIZE = 50;

type Params = { action?: string; actor?: string; target?: string; from?: string; to?: string; page?: string };

function targetHref(type: string, id: string | null): string | null {
  if (!id) return null;
  if (type === "Session") return `/sessions/${id}`;
  if (type === "Child") return `/children/${id}`;
  if (type === "User") return `/admin/teachers/${id}`;
  return null;
}

export default async function AuditPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireAdmin();
  const { timeZone } = await getOrg();
  const p = await searchParams;
  const page = Math.max(1, Number(p.page) || 1);
  const where: Prisma.AuditLogWhereInput = {};
  if (p.action) where.action = p.action.endsWith(".*") ? { startsWith: p.action.slice(0, -1) } : p.action;
  if (p.actor) where.actorId = p.actor === "system" ? null : p.actor;
  if (p.target?.trim()) where.OR = [{ targetId: p.target.trim() }, { metadata: { path: ["sessionId"], equals: p.target.trim() } }];
  if (p.from || p.to) {
    where.createdAt = {
      ...(p.from && /^\d{4}-\d{2}-\d{2}$/.test(p.from) ? { gte: fromISODate(p.from) } : {}),
      ...(p.to && /^\d{4}-\d{2}-\d{2}$/.test(p.to) ? { lt: new Date(fromISODate(p.to).getTime() + 24 * 3600 * 1000) } : {}),
    };
  }
  const [actors, total, rows] = await Promise.all([
    db.user.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.auditLog.count({ where }),
    db.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { actor: { select: { id: true, name: true, email: true } } },
    }),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const groups = [...new Set(AUDIT_ACTIONS.map((a) => a.split(".")[0]!))];
  const qs = (o: Partial<Params>) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...p, ...o })) if (v) sp.set(k, v);
    return sp.toString();
  };

  return (
    <>
      <PageHeader title="Audit log" description={`${total} event${total === 1 ? "" : "s"}`} />
      <Card className="mb-4 p-4">
        <form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6" method="get">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="a-action">Action</Label>
            <NativeSelect id="a-action" name="action" defaultValue={p.action ?? ""}>
              <option value="">All actions</option>
              {groups.map((g) => (
                <optgroup key={g} label={g}>
                  <option value={`${g}.*`}>All {g} events</option>
                  {AUDIT_ACTIONS.filter((a) => a.startsWith(`${g}.`)).map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </optgroup>
              ))}
            </NativeSelect>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="a-actor">User</Label>
            <NativeSelect id="a-actor" name="actor" defaultValue={p.actor ?? ""}>
              <option value="">Anyone</option>
              <option value="system">System / public link</option>
              {actors.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="a-target">Target ID</Label>
            <Input id="a-target" name="target" defaultValue={p.target} placeholder="Session, child or user ID" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="a-from">From</Label>
            <Input id="a-from" name="from" type="date" defaultValue={p.from} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="a-to">To</Label>
            <Input id="a-to" name="to" type="date" defaultValue={p.to} />
          </div>
          <div className="flex items-end gap-2">
            <Button type="submit">
              <Filter /> Apply
            </Button>
            <Button asChild variant="ghost">
              <Link href="/admin/audit">Clear</Link>
            </Button>
          </div>
        </form>
      </Card>
      {rows.length === 0 ? (
        <EmptyState title="No events match" />
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="bg-muted/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2">When</th>
                <th className="px-3 py-2">Who</th>
                <th className="px-3 py-2">Action</th>
                <th className="px-3 py-2">Target</th>
                <th className="px-3 py-2">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((r) => {
                const href = targetHref(r.targetType, r.targetId);
                const meta = r.metadata && typeof r.metadata === "object" && Object.keys(r.metadata).length ? JSON.stringify(r.metadata, null, 1) : null;
                return (
                  <tr key={r.id} className="align-top">
                    <td className="whitespace-nowrap px-3 py-2 tabular-nums">{formatDateTime(r.createdAt, timeZone)}</td>
                    <td className="px-3 py-2">
                      {r.actor ? (
                        <Link className="text-primary hover:underline" href={`/admin/audit?${qs({ actor: r.actor.id, page: undefined })}`}>
                          {r.actor.name}
                        </Link>
                      ) : (
                        <span className="text-muted-foreground">System / public</span>
                      )}
                      {r.ip && <p className="text-xs text-muted-foreground">{r.ip}</p>}
                    </td>
                    <td className="px-3 py-2">
                      <code className="rounded bg-muted px-1.5 py-0.5 text-xs">{r.action}</code>
                    </td>
                    <td className="px-3 py-2">
                      <span className="text-muted-foreground">{r.targetType}</span>
                      {r.targetId && (
                        <p className="max-w-40 truncate font-mono text-xs" title={r.targetId}>
                          {href ? (
                            <Link href={href} className="text-primary hover:underline">
                              {r.targetId}
                            </Link>
                          ) : (
                            r.targetId
                          )}
                        </p>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      {meta && (
                        <details>
                          <summary className="cursor-pointer text-xs text-muted-foreground">metadata</summary>
                          <pre className="mt-1 max-w-sm overflow-x-auto whitespace-pre-wrap break-all rounded bg-muted p-2 text-xs">{meta}</pre>
                        </details>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {pages > 1 && (
        <nav className="mt-4 flex items-center justify-between" aria-label="Pagination">
          <Button asChild variant="outline" size="sm" className={page <= 1 ? "pointer-events-none opacity-50" : ""}>
            <Link href={`/admin/audit?${qs({ page: String(page - 1) })}`}>
              <ChevronLeft /> Previous
            </Link>
          </Button>
          <span className="text-sm text-muted-foreground">
            Page {page} of {pages}
          </span>
          <Button asChild variant="outline" size="sm" className={page >= pages ? "pointer-events-none opacity-50" : ""}>
            <Link href={`/admin/audit?${qs({ page: String(page + 1) })}`}>
              Next <ChevronRight />
            </Link>
          </Button>
        </nav>
      )}
    </>
  );
}
