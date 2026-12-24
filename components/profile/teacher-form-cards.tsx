import { db } from "@/lib/db";
import { storageDriverName } from "@/lib/storage";
import { signedFormsWhere } from "@/lib/org-forms";
import { SignedFormCard } from "@/components/common/signed-form-card";

/** The forms each teacher signs (set up in Settings), with this teacher's signed copies. The page decides who may see them. */
export async function TeacherFormCards({ userId, className }: { userId: string; className?: string }) {
  const [forms, signed] = await Promise.all([
    db.orgDocument.findMany({ where: signedFormsWhere("TEACHER", { signedByTeachers: { some: { userId } } }), orderBy: { name: "asc" } }),
    db.responsibilityForm.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, include: { uploadedBy: { select: { name: true } } } }),
  ]);
  const driver = storageDriverName();
  const filesFor = (orgFormId: string | null) =>
    signed
      .filter((f) => f.orgFormId === orgFormId)
      .map((f) => ({ id: f.id, fileName: f.fileName, sizeBytes: f.sizeBytes, createdAt: f.createdAt.toISOString(), uploadedBy: f.uploadedBy.name }));
  const unlinked = filesFor(null);
  return (
    <>
      {forms.map((form) => (
        <SignedFormCard
          key={form.id}
          className={className}
          target={{ kind: "teacher", userId }}
          form={{ id: form.id, name: form.name, description: form.description, hasBlank: !!form.storageKey }}
          canUpload={form.collectSigned}
          canEdit
          driver={driver}
          files={filesFor(form.id)}
        />
      ))}
      {unlinked.length > 0 && (
        <SignedFormCard className={className} target={{ kind: "teacher", userId }} form={{ id: "", name: "Other signed forms", description: null, hasBlank: false }} canUpload={false} canEdit driver={driver} files={unlinked} />
      )}
    </>
  );
}
