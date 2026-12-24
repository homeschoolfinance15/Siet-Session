import { db } from "@/lib/db";
import { storageDriverName } from "@/lib/storage";
import { SignedFormCard } from "@/components/common/signed-form-card";

/** A teacher's signed SEIT Responsibilities Form. The page decides who may see it. */
export async function ResponsibilityFormCard({ userId, className }: { userId: string; className?: string }) {
  const forms = await db.responsibilityForm.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    include: { uploadedBy: { select: { name: true } } },
  });
  return (
    <SignedFormCard
      id="responsibility-form"
      className={className}
      target={{ kind: "responsibility-form", userId }}
      title="Signed SEIT Responsibilities Form"
      description="Stored privately. Only this teacher and admins can open it."
      canEdit
      driver={storageDriverName()}
      files={forms.map((f) => ({
        id: f.id,
        fileName: f.fileName,
        sizeBytes: f.sizeBytes,
        createdAt: f.createdAt.toISOString(),
        uploadedBy: f.uploadedBy.name,
      }))}
    />
  );
}
