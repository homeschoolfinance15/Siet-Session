import Image from "next/image";
import { redirect } from "next/navigation";
import { Clock } from "lucide-react";
import { requireUser } from "@/lib/auth/dal";
import { logoutAction } from "@/lib/actions/auth";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export const metadata = { title: "Waiting for approval" };

export default async function PendingPage() {
  const u = await requireUser();
  if (u.status === "APPROVED") redirect("/");
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-4 py-8">
      <Image src="/logo.png" alt="Almond Tree New York" width={120} height={75} className="mb-6" />
      <Card className="w-full max-w-md text-center">
        <CardHeader className="items-center">
          <div className="mx-auto mb-2 flex size-12 items-center justify-center rounded-full bg-draft-bg text-draft-fg">
            <Clock className="size-6" />
          </div>
          <CardTitle>Waiting for admin approval</CardTitle>
          <CardDescription>
            Thanks, {u.name}. Your account ({u.email}) has been created. An administrator needs to approve it before you
            can add children and log sessions. You&apos;ll get an email when it&apos;s approved.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          <Button variant="outline" asChild>
            <a href="/pending">Check again</a>
          </Button>
          <form action={logoutAction}>
            <Button variant="ghost" className="w-full" type="submit">Sign out</Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
