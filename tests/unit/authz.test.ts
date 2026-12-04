import { describe, expect, it } from "vitest";
import { canEditSession, childScope, sessionScope, documentScope } from "@/lib/authz";
import type { CurrentUser } from "@/lib/auth/dal";

const user = (role: "ADMIN" | "TEACHER", id = "u1"): CurrentUser => ({
  id,
  email: `${id}@x.test`,
  name: id,
  role,
  status: "APPROVED",
  certificationNumber: null,
  title: null,
  phone: null,
  defaultSignatureKey: null,
});
const draft = { teacherId: "u1", status: "DRAFT", supersededAt: null, archivedAt: null };

describe("authorization scopes", () => {
  it("limits teachers to their own records and lets admins see everything", () => {
    expect(childScope(user("TEACHER"))).toEqual({ teacherId: "u1" });
    expect(sessionScope(user("TEACHER"))).toEqual({ teacherId: "u1" });
    expect(JSON.stringify(documentScope(user("TEACHER")))).toContain("u1");
    expect(childScope(user("ADMIN"))).toEqual({});
    expect(sessionScope(user("ADMIN"))).toEqual({});
  });

  it("only lets the owning teacher edit an open draft", () => {
    expect(canEditSession(user("TEACHER"), draft)).toBe(true);
    expect(canEditSession(user("TEACHER", "u2"), draft)).toBe(false);
    expect(canEditSession(user("ADMIN", "admin"), draft)).toBe(false);
    expect(canEditSession(user("TEACHER"), { ...draft, status: "SIGNED" })).toBe(false);
    expect(canEditSession(user("TEACHER"), { ...draft, supersededAt: new Date() })).toBe(false);
    expect(canEditSession(user("TEACHER"), { ...draft, archivedAt: new Date() })).toBe(false);
  });
});
