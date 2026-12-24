import { requireApproved } from "@/lib/auth/dal";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ResponsibilityFormCard } from "@/components/profile/responsibility-form-card";
import { DefaultSignature, PasswordForm, ProfileForm } from "@/components/profile/profile-forms";

export const metadata = { title: "Profile" };

export default async function ProfilePage() {
  const user = await requireApproved();
  return (
    <>
      <PageHeader title="Profile" description={user.email} />
      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Your details</CardTitle>
            <CardDescription>Your name, certification # and title are printed on every note you sign.</CardDescription>
          </CardHeader>
          <CardContent>
            <ProfileForm
              initial={{ name: user.name, phone: user.phone ?? "", certificationNumber: user.certificationNumber ?? "", title: user.title ?? "" }}
            />
          </CardContent>
        </Card>
        {user.role === "TEACHER" && <ResponsibilityFormCard userId={user.id} />}
        <Card>
          <CardHeader>
            <CardTitle>Default signature</CardTitle>
            <CardDescription>Saved privately and offered when you sign a note, so you don&apos;t have to draw it every time.</CardDescription>
          </CardHeader>
          <CardContent>
            <DefaultSignature hasSignature={!!user.defaultSignatureKey} name={user.name} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Change password</CardTitle>
          </CardHeader>
          <CardContent>
            <PasswordForm />
          </CardContent>
        </Card>
      </div>
    </>
  );
}
