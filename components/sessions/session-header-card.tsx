import Link from "next/link";
import { getOrg } from "@/lib/org";
import { formatDateUS, formatTime12, durationMinutes, mandateLabel, type Mandate } from "@/lib/utils";

export type HeaderInfo = {
  childId: string;
  childName: string;
  nycId: string;
  dob: Date;
  seitName: string;
  site: string | null;
  sessionDate: Date;
  startTime: string;
  endTime: string;
} & Mandate;

function Cell({ label, children, id, wide }: { label: string; children: React.ReactNode; id?: string; wide?: boolean }) {
  return (
    <div id={id} className={wide ? "col-span-2 sm:col-span-1" : undefined}>
      <dt className="text-[11px] font-bold uppercase tracking-wide text-primary">{label}</dt>
      <dd className="text-sm">{children || <span className="text-muted-foreground">—</span>}</dd>
    </div>
  );
}

export async function SessionHeaderCard({ h, editSlot, canEditChild }: { h: HeaderInfo; editSlot?: React.ReactNode; canEditChild?: boolean }) {
  const { childIdLabel, staffTerm } = await getOrg();
  const dur = durationMinutes(h.startTime, h.endTime);
  return (
    <section aria-label="Session header" className="rounded-xl border bg-card p-4 shadow-sm">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
        <Cell label="Child name" wide>{h.childName}</Cell>
        <Cell label={`${childIdLabel} #`}>{h.nycId}</Cell>
        <Cell label="Date of birth">{formatDateUS(h.dob)}</Cell>
        <Cell label={`${staffTerm} name`} wide>{h.seitName}</Cell>
        <Cell label="Site / location">{h.site}</Cell>
        <Cell label="Session date">{formatDateUS(h.sessionDate)}</Cell>
        <Cell label="Start time" id="field-startTime">{formatTime12(h.startTime)}</Cell>
        <Cell label="End time" id="field-endTime">
          {formatTime12(h.endTime)}
          {dur != null && <span className="text-muted-foreground"> · {dur} min</span>}
        </Cell>
        <Cell label="IEP mandate">{mandateLabel(h)}</Cell>
      </dl>
      {(editSlot || canEditChild) && (
        <div className="mt-3 flex flex-wrap items-center gap-3 border-t pt-3">
          {editSlot}
          {canEditChild && (
            <Link href={`/children/${h.childId}/edit`} className="text-sm text-primary hover:underline">
              Edit child details
            </Link>
          )}
        </div>
      )}
    </section>
  );
}
