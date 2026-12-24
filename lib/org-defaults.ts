/** Organization settings that both the server and the browser need. Values come from Settings (lib/org.ts). */
export type OrgTerms = {
  appName: string;
  /** What the child's ID number is called, e.g. "NYC ID". */
  childIdLabel: string;
  /** What the organization calls its teachers, e.g. "SEIT". */
  staffTerm: string;
  timeZone: string;
};

export const DEFAULT_TIME_ZONE = "America/New_York";

/** Same starting values as the columns in prisma/schema.prisma. */
export const DEFAULT_TERMS: OrgTerms = {
  appName: "SEIT Notes",
  childIdLabel: "NYC ID",
  staffTerm: "SEIT",
  timeZone: DEFAULT_TIME_ZONE,
};

export const DEFAULT_BRAND_COLOR = "#25306b";

export const TIME_ZONES = [
  { value: "America/New_York", label: "Eastern (New York)" },
  { value: "America/Chicago", label: "Central (Chicago)" },
  { value: "America/Denver", label: "Mountain (Denver)" },
  { value: "America/Phoenix", label: "Mountain, no daylight saving (Phoenix)" },
  { value: "America/Los_Angeles", label: "Pacific (Los Angeles)" },
  { value: "America/Anchorage", label: "Alaska (Anchorage)" },
  { value: "Pacific/Honolulu", label: "Hawaii (Honolulu)" },
  { value: "America/Puerto_Rico", label: "Atlantic (Puerto Rico)" },
] as const;

export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** White text on the color must stay readable (WCAG AA, 4.5:1). */
export function isReadableBrandColor(hex: string): boolean {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05) >= 4.5;
}

/** "an SEIT teacher" / "a therapist": staff terms are typed by the organization. */
export function withArticle(term: string): string {
  // Abbreviations are read letter by letter: "an SLP", but "a SEIT" is said as a word.
  if (/^SEIT\b/i.test(term)) return `a ${term}`;
  if (/^[A-Z]{2,}\b/.test(term)) return `${/^[AEFHILMNORSX]/.test(term) ? "an" : "a"} ${term}`;
  return `${/^[aeiou]/i.test(term) ? "an" : "a"} ${term}`;
}
