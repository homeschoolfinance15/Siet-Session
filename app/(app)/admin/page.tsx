import Link from "next/link";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/dal";
import { PageHeader } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export const metadata = { title: "Admin overview" };

function startOfWeekUTC() {
  const now = new Date();
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const day = d.getUTCDay(); // 0 = Sunday
  d.setUTCDate(d.getUTCDate() - ((day + 6) % 7)); // Monday
  return d;
}

export default async function AdminOverview() {
  await requireAdmin();
  const weekStart = startOfWeekUTC();
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 3600 * 1000);
  const [teachers, pending, children, sessionsWeek, staleDrafts] = await Promise.all([
    db.user.count({ where: { role: "TEACHER", status: "APPROVED" } }),
    db.user.count({ where: { status: "PENDING" } }),
    db.child.count({ where: { archivedAt: null } }),
    db.session.count({ where: { archivedAt: null, sessionDate: { gte: weekStart } } }),
    db.session.count({ where: { archivedAt: null, status: "DRAFT", createdAt: { lt: sevenDaysAgo } } }),
  ]);
  const stats = [
    { label: "Active teachers", value: teachers, href: "/admin/teachers?status=APPROVED" },
    { label: "Pending approvals", value: pending, href: "/admin/teachers?status=PENDING", warn: pending > 0 },
    { label: "Children", value: children, href: "/admin/children" },
    { label: "Sessions this week", value: sessionsWeek, href: "/admin/sessions?range=week" },
    { label: "Drafts older than 7 days", value: staleDrafts, href: "/admin/sessions?status=DRAFT&stale=1", warn: staleDrafts > 0 },
  ];
  return (
    <>
      <PageHeader title="Admin overview" />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {stats.map((s) => (
          <Link key={s.label} href={s.href} className="group">
            <Card className={cn("h-full p-4 transition-colors group-hover:border-primary/40", s.warn && "border-draft/60 bg-draft-bg")}>
              <p className={cn("text-3xl font-semibold tabular-nums", s.warn && "text-draft-fg")}>{s.value}</p>
              <p className="mt-1 text-sm text-muted-foreground">{s.label}</p>
            </Card>
          </Link>
        ))}
      </div>
    </>
  );
}
