import Link from "next/link";
import { Pencil } from "lucide-react";
import { db } from "@/lib/db";
import { getOrg } from "@/lib/org";
import { signedFormsWhere } from "@/lib/org-forms";
import { requireApproved } from "@/lib/auth/dal";
import { getChildOr404 } from "@/lib/authz";
import { storageDriverName } from "@/lib/storage";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { GoalsManager } from "@/components/children/goals-manager";
import { NoteFormProvider } from "@/components/note-form-provider";
import { DocumentsPanel } from "@/components/children/documents-panel";
import { SignedFormCard } from "@/components/common/signed-form-card";
import { SessionsTab } from "@/components/sessions/sessions-tab";
import { ReassignChild } from "@/components/admin/reassign-child";
import { DeleteChildButton } from "@/components/children/delete-child-button";
import { cn, formatDateUS, fullName, mandateLabel } from "@/lib/utils";

export async function generateMetadata() {
  return { title: "Child" };
}

const TABS = [
  { key: "sessions", label: "Sessions" },
  { key: "details", label: "Details" },
  { key: "documents", label: "Documents" },
] as const;

export default async function ChildPage({
  params,
  searchParams,
}: {
  params: Promise<{ childId: string }>;
  searchParams: Promise<{ tab?: string; created?: string }>;
}) {
  const user = await requireApproved();
  const { childIdLabel } = await getOrg();
  const { childId } = await params;
  const { tab: tabParam, created } = await searchParams;
  const child = await getChildOr404(user, childId);
  const tab = TABS.some((t) => t.key === tabParam) ? tabParam! : "sessions";
  const isOwner = child.teacherId === user.id;
  const canEdit = isOwner || user.role === "ADMIN";
  const teacher = !isOwner ? await db.user.findUnique({ where: { id: child.teacherId }, select: { name: true } }) : null;

  return (
    <>
      <PageHeader
        back={{ href: user.role === "ADMIN" && !isOwner ? "/admin/children" : "/children", label: "Children" }}
        title={
          <span className="flex flex-wrap items-center gap-2">
            {fullName(child)} {child.archivedAt && <Badge variant="muted">Archived</Badge>}
          </span>
        }
        description={
          <>
            {childIdLabel} {child.nycId} · DOB {formatDateUS(child.dob)}
            {mandateLabel(child) && <> · {mandateLabel(child)}</>}
            {teacher && <> · Teacher: {teacher.name}</>}
          </>
        }
      />
      {created && <Alert variant="success" className="mb-4">Child added. Add their IEP goals below, then upload documents.</Alert>}

      <nav aria-label="Child sections" className="mb-4 flex gap-1 rounded-lg bg-muted p-1">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={`/children/${child.id}?tab=${t.key}`}
            aria-current={tab === t.key ? "page" : undefined}
            className={cn(
              "flex h-10 flex-1 items-center justify-center rounded-md text-sm font-medium",
              tab === t.key ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {tab === "sessions" && <SessionsTab user={user} child={child} />}

      {tab === "details" && <DetailsTab childId={child.id} canEdit={canEdit} isAdmin={user.role === "ADMIN"} />}

      {tab === "documents" && <DocumentsTab childId={child.id} canEdit={canEdit} />}
    </>
  );
}

async function DetailsTab({ childId, canEdit, isAdmin }: { childId: string; canEdit: boolean; isAdmin: boolean }) {
  const { childIdLabel, noteForm } = await getOrg();
  const child = await db.child.findUniqueOrThrow({
    where: { id: childId },
    include: {
      goals: { orderBy: [{ active: "desc" }, { createdAt: "asc" }] },
      teacher: { select: { id: true, name: true } },
      _count: { select: { sessions: true, documents: true } },
    },
  });
  const signedCount = canEdit ? await db.session.count({ where: { childId: child.id, status: "SIGNED" } }) : 0;
  const teachers = isAdmin
    ? await db.user.findMany({ where: { status: "APPROVED" }, select: { id: true, name: true }, orderBy: { name: "asc" } })
    : [];
  const rows: [string, string][] = [
    ["Name", fullName(child)],
    [`${childIdLabel} #`, child.nycId],
    ["Date of birth", formatDateUS(child.dob)],
    ["Site / location", child.site || "—"],
    ["IEP mandate", mandateLabel(child) || "—"],
  ];
  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <CardTitle>Details</CardTitle>
          {canEdit && (
            <Button variant="outline" size="sm" asChild>
              <Link href={`/children/${child.id}/edit`}>
                <Pencil /> Edit
              </Link>
            </Button>
          )}
        </CardHeader>
        <CardContent>
          <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
            {rows.map(([k, v]) => (
              <div key={k}>
                <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{k}</dt>
                <dd className="text-sm">{v}</dd>
              </div>
            ))}
            <div className="sm:col-span-2">
              <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Teacher</dt>
              <dd className="flex flex-wrap items-center gap-3 text-sm">
                {child.teacher.name}
                {isAdmin && (
                  <ReassignChild childId={child.id} childName={fullName(child)} currentTeacherId={child.teacher.id} teachers={teachers} />
                )}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Notes</dt>
              <dd className="whitespace-pre-wrap text-sm">{child.notes || "—"}</dd>
            </div>
          </dl>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>IEP goals</CardTitle>
        </CardHeader>
        <CardContent>
          <NoteFormProvider form={noteForm}>
            <GoalsManager
              childId={child.id}
              canEdit={canEdit}
              goals={child.goals.map((g) => ({ id: g.id, area: g.area, text: g.text, active: g.active }))}
            />
          </NoteFormProvider>
        </CardContent>
      </Card>
      {canEdit && (
        <Card className="border-destructive/30">
          <CardHeader>
            <CardTitle>Delete child</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 text-sm">
            {signedCount > 0 && !isAdmin ? (
              <p className="text-muted-foreground">
                {fullName(child)} has signed notes, so only an admin can delete this child. You can archive them instead (Edit → Archive).
              </p>
            ) : (
              <>
                <p className="text-muted-foreground">Permanently deletes this child with all their session notes, goals and documents.</p>
                <div>
                  <DeleteChildButton
                    childId={child.id}
                    childName={fullName(child)}
                    counts={{ sessions: child._count.sessions, signed: signedCount, documents: child._count.documents }}
                    backHref={isAdmin ? "/admin/children" : "/children"}
                  />
                </div>
              </>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

async function DocumentsTab({ childId, canEdit }: { childId: string; canEdit: boolean }) {
  const docs = await db.childDocument.findMany({
    where: { childId },
    orderBy: { createdAt: "desc" },
    include: { uploadedBy: { select: { name: true } } },
  });
  const driver = storageDriverName();
  const forms = await db.orgDocument.findMany({ where: signedFormsWhere("CHILD", { signedForChildren: { some: { childId } } }), orderBy: { name: "asc" } });
  const others = docs.filter((d) => !d.orgFormId);
  return (
    <div className="flex flex-col gap-4">
      {forms.map((form) => (
        <SignedFormCard
          key={form.id}
          target={{ kind: "child", childId }}
          form={{ id: form.id, name: form.name, description: form.description, hasBlank: !!form.storageKey }}
          canUpload={form.collectSigned}
          canEdit={canEdit}
          driver={driver}
          files={docs
            .filter((d) => d.orgFormId === form.id)
            .map((d) => ({ id: d.id, fileName: d.fileName, sizeBytes: d.sizeBytes, createdAt: d.createdAt.toISOString(), uploadedBy: d.uploadedBy.name }))}
        />
      ))}
      <DocumentsPanel
        childId={childId}
        canEdit={canEdit}
        driver={driver}
        docs={others.map((d) => ({
          id: d.id,
          category: d.category,
          label: d.label,
          fileName: d.fileName,
          mimeType: d.mimeType,
          sizeBytes: d.sizeBytes,
          createdAt: d.createdAt.toISOString(),
          uploadedBy: d.uploadedBy.name,
        }))}
      />
    </div>
  );
}
