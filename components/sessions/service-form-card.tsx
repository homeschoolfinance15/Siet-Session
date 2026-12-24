import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";
import { db } from "@/lib/db";
import { getOrg } from "@/lib/org";
import type { PeriodOption, servicePeriodOptions } from "@/lib/service-form";

/** Pick a month or a week and open the filled-in invoice, ready to print. */
export async function ServiceFormCard({ childId, options }: { childId: string; options: ReturnType<typeof servicePeriodOptions> }) {
  const first = options.months.find((m) => m.signed > 0);
  if (!first) return null;
  const { invoiceTemplateId } = await getOrg();
  const own = invoiceTemplateId ? await db.orgDocument.findUnique({ where: { id: invoiceTemplateId }, select: { name: true } }) : null;
  const option = (o: PeriodOption) => (
    <option key={o.value} value={o.value} disabled={o.signed === 0}>
      {`${o.label} · ${o.signed} signed${o.unsigned ? `, ${o.unsigned} unsigned` : ""}`}
    </option>
  );
  return (
    <Card>
      <CardHeader>
        <CardTitle>Invoice ({own?.name ?? "SEIT Service Form"})</CardTitle>
        <CardDescription>Lists every signed session in the month or week you choose, ready to print and sign by hand. Unsigned drafts are left out.</CardDescription>
      </CardHeader>
      <CardContent>
        <form action={`/api/children/${childId}/service-form`} method="get" target="_blank" className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <Label htmlFor="service-period">Month or week</Label>
            <NativeSelect id="service-period" name="period" defaultValue={first.value}>
              <optgroup label="Whole month">{options.months.map(option)}</optgroup>
              <optgroup label="One week">{options.weeks.map(option)}</optgroup>
            </NativeSelect>
          </div>
          <Button type="submit" className="h-11">
            <Printer /> Open to print
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
