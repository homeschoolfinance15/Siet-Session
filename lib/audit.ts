import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { getClientIp } from "@/lib/request";

export const AUDIT_ACTIONS = [
  "auth.login",
  "auth.login_failed",
  "auth.logout",
  "auth.signup",
  "auth.password_reset_requested",
  "auth.password_reset",
  "auth.password_changed",
  "user.approve",
  "user.reject",
  "user.disable",
  "user.enable",
  "user.promote_admin",
  "user.demote_admin",
  "user.profile_update",
  "user.signature_update",
  "child.create",
  "child.update",
  "child.archive",
  "child.unarchive",
  "child.reassign",
  "child.delete",
  "child.first_attend_submit",
  "child.first_attend_update",
  "goal.create",
  "goal.update",
  "document.upload",
  "document.view",
  "document.download",
  "document.delete",
  "document.update",
  "responsibility_form.upload",
  "responsibility_form.view",
  "responsibility_form.download",
  "responsibility_form.delete",
  "session.create",
  "session.update_header",
  "session.archive",
  "session.delete",
  "session.narrative_save",
  "session.narrative_delete",
  "session.ai_parse",
  "session.ai_transcribe",
  "session.sign",
  "session.amend",
  "session.download",
  "session.view_pdf",
  "child.service_form",
  "share.create",
  "share.revoke",
  "share.access",
  "share.native",
  "settings.update",
  "org_document.upload",
  "org_document.update",
  "org_document.view",
  "org_document.download",
  "org_document.delete",
  "export.zip",
  "admin.bootstrap",
  "cron.cleanup",
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export async function audit(params: {
  actorId: string | null;
  action: AuditAction;
  targetType: string;
  targetId?: string | null;
  metadata?: Prisma.InputJsonValue;
  ip?: string | null;
}) {
  try {
    let ip = params.ip;
    if (ip === undefined) {
      try {
        ip = await getClientIp();
      } catch {
        ip = null;
      }
    }
    await db.auditLog.create({
      data: {
        actorId: params.actorId,
        action: params.action,
        targetType: params.targetType,
        targetId: params.targetId ?? null,
        metadata: params.metadata ?? {},
        ip: ip ?? null,
      },
    });
  } catch (e) {
    // Audit failures must never break the user flow, but should be visible in logs.
    console.error("[audit] failed to write", params.action, e);
  }
}
