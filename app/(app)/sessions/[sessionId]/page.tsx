import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getOrg } from "@/lib/org";
import { requireApproved } from "@/lib/auth/dal";
import { canEditSession, findSessionForUser } from "@/lib/authz";
import { coerceSessionNote, upgradeDraftNote } from "@/lib/schema/sessionNote";
import { resolveNoteForm } from "@/lib/schema/note-form";
import { getIn, isFilled, noteLeafPaths } from "@/lib/schema/paths";
import { storageDriverName } from "@/lib/storage";
import { NoteFormProvider } from "@/components/note-form-provider";
import { PageHeader } from "@/components/layout/page-header";
import { SessionStatusBadge } from "@/components/admin/status-badge";
import { SessionHeaderCard } from "@/components/sessions/session-header-card";
import { EditHeaderDialog } from "@/components/sessions/edit-header-dialog";
import { SessionWorkspace } from "@/components/sessions/session-workspace";
import { Alert } from "@/components/ui/alert";
import { SignedNoteCard } from "@/components/sessions/signed-note-card";
import { DeleteSessionButton } from "@/components/sessions/delete-session-button";
import { SessionNarrativeCard } from "@/components/sessions/session-narrative-card";
import { ShareNote } from "@/components/sessions/share-note";
import { noteDownloadName } from "@/lib/pdf/note-file";
import { shareLinkState } from "@/lib/share/links";
import { formatDateUS, fullName, toISODate } from "@/lib/utils";

export const metadata = { title: "Session note" };

export default async function SessionPage({ params }: { params: Promise<{ sessionId: string }> }) {
  const user = await requireApproved();
  const org = await getOrg();
  const { sessionId } = await params;
  const s0 = await findSessionForUser(user, sessionId);
  if (!s0) notFound();
  const s = await db.session.findUniqueOrThrow({
    where: { id: s0.id },
    include: {
      child: { include: { goals: { where: { active: true }, orderBy: { createdAt: "asc" } } } },
      teacher: { select: { name: true } },
      supersedes: { select: { id: true, version: true } },
      supersededBy: { select: { id: true, status: true, version: true, archivedAt: true } },
      shareLinks: { orderBy: { createdAt: "desc" }, take: 20, include: { createdBy: { select: { name: true } } } },
      narrative: true,
    },
  });
  const editable = canEditSession(user, s);
  const narrativeBy = s.narrative?.updatedById
    ? ((await db.user.findUnique({ where: { id: s.narrative.updatedById }, select: { name: true } }))?.name ?? null)
    : null;
  const stored = coerceSessionNote(s.formData);
  // Signed notes are shown exactly as signed; only drafts move to the current form.
  const note = s.status === "DRAFT" ? upgradeDraftNote(stored) : stored;
  const noteForm = s.status === "DRAFT" ? org.noteForm : resolveNoteForm(s.noteForm);
  const aiFilled = (Array.isArray(s.aiFilledFields) ? (s.aiFilledFields as string[]) : []).filter((p) => !p.startsWith("collaboration."));

  return (
    <>
      <PageHeader
        back={{ href: `/children/${s.childId}`, label: fullName(s.child) }}
        title={
          <span className="flex flex-wrap items-center gap-2">
            Session note <SessionStatusBadge status={s.status} superseded={!!s.supersededAt} />
          </span>
        }
        description={`${fullName(s.child)} · ${formatDateUS(s.sessionDate)}${s.version > 1 ? ` · Amendment v${s.version}` : ""}`}
        actions={
          s.teacherId === user.id || user.role === "ADMIN" ? (
            <DeleteSessionButton sessionId={s.id} childId={s.childId} signed={s.status === "SIGNED"} />
          ) : undefined
        }
      />
      {!editable && s.status === "DRAFT" && (
        <Alert variant="info" className="mb-4">
          {s.archivedAt ? "This draft is archived." : `Read-only: this draft belongs to ${s.teacher.name}.`}
        </Alert>
      )}
      <div className="flex flex-col gap-4">
        {s.status === "SIGNED" && s.signedAt && (
          <SignedNoteCard
            s={{ ...s, signedAt: s.signedAt }}
            canAmend={s.teacherId === user.id && !s.supersededAt && !s.archivedAt}
            amendment={s.supersededBy}
            supersedes={s.supersedes}
            shareSlot={
              <ShareNote
                sessionId={s.id}
                fileName={noteDownloadName(s, org.staffTerm)}
                title={`${org.staffTerm} session note – ${fullName(s.child)} – ${formatDateUS(s.sessionDate)}`}
                mailSubject={`${org.staffTerm} session note – ${formatDateUS(s.sessionDate)}`}
                canCreate={!s.supersededAt && !s.archivedAt}
                links={s.shareLinks.map((l) => ({
                  id: l.id,
                  state: shareLinkState(l),
                  createdAt: l.createdAt.toISOString(),
                  expiresAt: l.expiresAt.toISOString(),
                  revokedAt: l.revokedAt?.toISOString() ?? null,
                  accessCount: l.accessCount,
                  lastAccessAt: l.lastAccessAt?.toISOString() ?? null,
                  createdBy: l.createdBy.name,
                }))}
              />
            }
          />
        )}
        {s.status === "DRAFT" && s.supersedes && (
          <Alert variant="info">
            This is an amendment (version {s.version}) of a{" "}
            <a className="font-medium underline" href={`/sessions/${s.supersedes.id}`}>
              signed note
            </a>
            . The original stays on file and is marked &quot;Superseded&quot; when you sign this one.
          </Alert>
        )}
        <SessionHeaderCard
          h={{
            childId: s.childId,
            childName: fullName(s.child),
            nycId: s.child.nycId,
            dob: s.child.dob,
            seitName: s.teacher.name,
            site: s.site,
            sessionDate: s.sessionDate,
            startTime: s.startTime,
            endTime: s.endTime,
            mandateFrequency: s.child.mandateFrequency,
            mandateMinutes: s.child.mandateMinutes,
            indirectFrequency: s.child.indirectFrequency,
            indirectMinutes: s.child.indirectMinutes,
          }}
          canEditChild={editable}
          editSlot={
            editable ? (
              <EditHeaderDialog
                sessionId={s.id}
                mandateMinutes={s.child.mandateMinutes}
                initial={{ sessionDate: toISODate(s.sessionDate), startTime: s.startTime, endTime: s.endTime, site: s.site ?? "" }}
              />
            ) : undefined
          }
        />
        <NoteFormProvider form={noteForm}>
          <SessionWorkspace
            sessionId={s.id}
            childId={s.childId}
            driver={storageDriverName()}
            transcript={s.transcript ?? ""}
            pristine={!s.aiParsedAt && !noteLeafPaths(note).some((p) => p !== "make_up_session.is_make_up" && p !== "session_shortened.is_shortened" && isFilled(getIn(note, p)))}
            initialNote={note}
            initialAiFilled={aiFilled}
            serverUpdatedAt={s.updatedAt.toISOString()}
            header={{ startTime: s.startTime, endTime: s.endTime, mandateMinutes: s.child.mandateMinutes, indirectMinutes: s.child.indirectMinutes }}
            goals={s.child.goals.map((g) => ({ id: g.id, area: g.area, text: g.text }))}
            readOnly={!editable}
            bottomSlot={
              <SessionNarrativeCard
                sessionId={s.id}
                canEdit={s.status === "DRAFT" && (s.teacherId === user.id || user.role === "ADMIN")}
                signed={s.status === "SIGNED"}
                initial={
                  s.narrative
                    ? {
                        text: s.narrative.text,
                        updatedAt: s.narrative.updatedAt.toISOString(),
                        updatedBy: narrativeBy,
                      }
                    : null
                }
              />
            }
            signer={
              editable
                ? { name: user.name, certificationNumber: user.certificationNumber, title: user.title, hasDefaultSignature: !!user.defaultSignatureKey }
                : null
            }
          />
        </NoteFormProvider>
      </div>
    </>
  );
}
