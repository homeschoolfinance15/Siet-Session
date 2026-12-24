import type { OrgFormAudience, Prisma } from "@prisma/client";

export const FORM_AUDIENCES: Record<OrgFormAudience, string> = {
  CHILD: "For each child",
  TEACHER: "For teachers",
  GENERAL: "General",
};

/** Forms to show as signed-copy cards: the ones that ask for a copy, and any that already have one (`onFile`). */
export const signedFormsWhere = (audience: "CHILD" | "TEACHER", onFile: Prisma.OrgDocumentWhereInput): Prisma.OrgDocumentWhereInput => ({
  kind: "FORM",
  OR: [{ audience, collectSigned: true }, onFile],
});
