import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/dal";

export default async function Home() {
  const u = await getCurrentUser();
  if (!u) redirect("/login");
  if (u.status !== "APPROVED") redirect("/pending");
  redirect(u.role === "ADMIN" ? "/admin" : "/dashboard");
}
