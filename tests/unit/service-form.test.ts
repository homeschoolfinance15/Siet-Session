import { describe, expect, it } from "vitest";
import { parseServicePeriod, servicePeriodOptions } from "@/lib/service-form";

const s = (day: string, status: "DRAFT" | "SIGNED" = "SIGNED", superseded = false) => ({
  sessionDate: new Date(`${day}T00:00:00Z`),
  status,
  supersededAt: superseded ? new Date() : null,
});

describe("service form periods", () => {
  it("reads a month", () => {
    expect(parseServicePeriod("2028-02")).toMatchObject({ kind: "month", from: "2028-02-01", to: "2028-02-29", label: "February 2028" });
  });

  it("reads a week from any of its days, Monday to Sunday", () => {
    for (const d of ["2026-11-30", "2026-12-02", "2026-12-06"]) {
      expect(parseServicePeriod(d)).toMatchObject({ kind: "week", value: "2026-11-30", from: "2026-11-30", to: "2026-12-06" });
    }
  });

  it("rejects anything else", () => {
    for (const v of [null, "", "2026", "2026-13", "2026-02-30", "2026-12-1", "x"]) expect(parseServicePeriod(v)).toBeNull();
  });

  it("lists months and weeks newest first, counting drafts apart and skipping replaced versions", () => {
    const { months, weeks } = servicePeriodOptions([s("2026-11-30"), s("2026-12-01"), s("2026-12-01", "SIGNED", true), s("2026-12-08", "DRAFT")]);
    expect(months.map((m) => [m.value, m.signed, m.unsigned])).toEqual([["2026-12", 1, 1], ["2026-11", 1, 0]]);
    expect(weeks.map((m) => [m.value, m.signed, m.unsigned])).toEqual([["2026-12-07", 0, 1], ["2026-11-30", 2, 0]]);
  });
});
