import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { ResetForm } from "@/components/auth/reset-form";

export const metadata = { title: "Reset password" };

export default async function ResetPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Choose a new password</CardTitle>
      </CardHeader>
      <CardContent>
        {token ? (
          <ResetForm token={token} />
        ) : (
          <Alert variant="destructive">
            This link is missing its token. <Link href="/forgot-password" className="underline">Request a new link</Link>.
          </Alert>
        )}
      </CardContent>
    </Card>
  );
}
