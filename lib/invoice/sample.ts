import { parseServicePeriod } from "@/lib/service-form";
import type { Org } from "@/lib/org";
import type { InvoiceInput } from "./render";

/** Made-up data for "Preview": more sessions than fit on most forms, so the second copy shows too. */
export function sampleInvoiceInput(org: Pick<Org, "name" | "address" | "preschoolCode">, lines: number): InvoiceInput {
  const n = Math.min(lines + 2, 60);
  return {
    org: { name: org.name || "Our Organization", address: org.address || "100 Main St", preschoolCode: org.preschoolCode ?? "C-000" },
    child: { firstName: "Sample", lastName: "Child", nycId: "123456789", dob: "2021-03-14", site: "Little Stars Preschool", mandateFrequency: 7.5, mandateMinutes: 60, indirectFrequency: 1, indirectMinutes: 30 },
    period: parseServicePeriod("2026-12")!,
    today: "2026-12-31",
    providers: [
      {
        name: "Test Teacher",
        certificationNumber: "1234567",
        title: "Teacher",
        sessions: Array.from({ length: n }, (_, i) => ({
          date: `2026-12-${String(Math.floor((i * 31) / n) + 1).padStart(2, "0")}`,
          startTime: "09:00",
          endTime: i % 5 === 4 ? "09:30" : "10:00",
          missedDate: i % 7 === 3 ? "2026-11-24" : null,
          type: i % 5 === 4 ? ("indirect" as const) : ("direct" as const),
          location: "Little Stars Preschool",
          groupSize: i % 6 === 5 ? "3" : "Individual",
        })),
      },
    ],
  };
}
