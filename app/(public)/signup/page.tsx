import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { SignupForm } from "@/components/auth/signup-form";

export const metadata = { title: "Create teacher account" };

export default function SignupPage() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Create a teacher account</CardTitle>
        <CardDescription>An administrator will approve your account before you can start.</CardDescription>
      </CardHeader>
      <CardContent>
        <SignupForm />
      </CardContent>
    </Card>
  );
}
