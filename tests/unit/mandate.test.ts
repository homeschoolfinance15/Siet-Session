import { describe, expect, it } from "vitest";
import { childSchema } from "@/lib/validation/child";
import { validateForSigning } from "@/lib/validation/signing";
import { sampleNote } from "@/lib/pdf/sample";
import { formatHours, mandateForType, mandateLabel } from "@/lib/utils";

const base = { firstName: "Ari", lastName: "Test", nycId: "123456789", dob: "2021-04-05" };
const parse = (m: Record<string, string>) => childSchema.safeParse({ ...base, ...m });
const direct = { mandateFrequency: 7.5, mandateMinutes: 60, indirectFrequency: null, indirectMinutes: null };
const both = { ...direct, indirectFrequency: 1, indirectMinutes: 30 };

describe("mandate form values", () => {
  it("accepts half steps, and treats indirect 0 as none", () => {
    const r = parse({ mandateFrequency: "7.5", mandateMinutes: "60", indirectFrequency: "0", indirectMinutes: "30" });
    expect(r.data).toMatchObject(direct);
  });

  it("keeps an indirect mandate, and allows leaving everything empty", () => {
    expect(parse({ mandateFrequency: "15", mandateMinutes: "30", indirectFrequency: "1.5", indirectMinutes: "60" }).data).toMatchObject({
      mandateFrequency: 15,
      indirectFrequency: 1.5,
      indirectMinutes: 60,
    });
    expect(parse({ mandateFrequency: "", mandateMinutes: "" }).data).toMatchObject({ mandateFrequency: null, mandateMinutes: null, indirectFrequency: null });
  });

  it("rejects text, negatives, and indirect without minutes", () => {
    expect(parse({ mandateFrequency: "abc" }).success).toBe(false);
    expect(parse({ mandateFrequency: "-1" }).success).toBe(false);
    expect(parse({ indirectFrequency: "1", indirectMinutes: "" }).success).toBe(false);
  });
});

describe("mandate display", () => {
  it("labels direct only as before, and both when there is indirect", () => {
    expect(mandateLabel(direct)).toBe("7.5 x 60 min / wk");
    expect(mandateLabel(both)).toBe("Direct 7.5 x 60 min / wk · Indirect 1 x 30 min / wk");
    expect(mandateLabel({ ...direct, mandateFrequency: null, mandateMinutes: null })).toBe("");
  });

  it("formats hours", () => {
    expect(formatHours(7.5)).toBe("7.5 hours");
    expect(formatHours(1)).toBe("1 hour");
  });
});

describe("indirect sessions", () => {
  it("use the indirect mandate, or the main one when there is none", () => {
    expect(mandateForType(both, "indirect")).toEqual({ frequency: 1, minutes: 30 });
    expect(mandateForType(both, "direct")).toEqual({ frequency: 7.5, minutes: 60 });
    expect(mandateForType(direct, "indirect")).toEqual({ frequency: 7.5, minutes: 60 });
  });

  it("compare their length with the indirect minutes when signing", () => {
    const note = { ...sampleNote(), session_type: "indirect" as const };
    const header = { startTime: "09:00", endTime: "09:30", mandateMinutes: 60 };
    expect(validateForSigning(note, { ...header, indirectMinutes: 30 }).warnings).toEqual([]);
    expect(validateForSigning(note, { ...header, indirectMinutes: null }).warnings).toHaveLength(1);
  });
});
