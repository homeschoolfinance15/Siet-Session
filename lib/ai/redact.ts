/**
 * Removes child identifiers from free text before it is sent to the AI.
 * The names/ID/DOB come from the database; the AI never needs them.
 */
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function redactChildIdentifiers(
  text: string,
  child: { firstName: string; lastName: string; nycId?: string | null; dobISO?: string | null },
): string {
  let out = text;
  const names = [`${child.firstName} ${child.lastName}`, child.lastName, child.firstName]
    .map((n) => n.trim())
    .filter((n) => n.length >= 2);
  for (const n of names) {
    out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${esc(n)}(?![\\p{L}\\p{N}])`, "giu"), "the child");
  }
  if (child.nycId && child.nycId.length >= 4) out = out.split(child.nycId).join("[ID]");
  if (child.dobISO) {
    const [y, m, d] = child.dobISO.split("-");
    for (const f of [child.dobISO, `${m}/${d}/${y}`, `${Number(m)}/${Number(d)}/${y}`]) out = out.split(f).join("[date]");
  }
  // "the child the child" can appear when first+last were said separately
  out = out.replace(/\bthe child(\s+the child)+\b/gi, "the child");
  // Capitalise at the start of the text or a sentence.
  return out.replace(/(^|[.!?]\s+)the child\b/g, (_m, pre: string) => `${pre}The child`);
}
