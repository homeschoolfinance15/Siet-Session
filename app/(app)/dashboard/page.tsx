import { requireApproved } from "@/lib/auth/dal";
import { PageHeader } from "@/components/layout/page-header";

export const metadata = { title: "Dashboard" };

export default async function Dashboard() {
  const u = await requireApproved();
  return <PageHeader title={`Hi, ${u.name.split(" ")[0]}`} description="Your children and sessions will appear here." />;
}
