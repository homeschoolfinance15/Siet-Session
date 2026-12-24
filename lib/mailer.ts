import "server-only";
import { getOrg } from "@/lib/org";

export type Mail = { to: string | string[]; subject: string; text: string; html?: string };

/** The address comes from MAIL_FROM. The name comes from Settings, then MAIL_FROM, then the app's name. */
export function mailFrom(env: string | undefined, org: { mailFromName: string | null; appName: string }): string {
  const m = env?.match(/^\s*"?([^"<]*?)"?\s*<([^<>]+)>\s*$/);
  const address = m?.[2]?.trim() || env?.trim() || "onboarding@resend.dev";
  const name = (org.mailFromName || m?.[1]?.trim() || org.appName).replace(/["<>\r\n\\]/g, "");
  return `"${name}" <${address}>`;
}

/**
 * Pluggable mailer. Uses Resend's HTTP API when RESEND_API_KEY is set,
 * otherwise logs to the console (development).
 */
export async function sendMail(mail: Mail): Promise<void> {
  const key = process.env.RESEND_API_KEY;
  const from = mailFrom(process.env.MAIL_FROM, await getOrg());
  if (!key) {
    console.info(
      `\n[mail:dev] To: ${Array.isArray(mail.to) ? mail.to.join(", ") : mail.to}\nSubject: ${mail.subject}\n\n${mail.text}\n`,
    );
    return;
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: mail.to, subject: mail.subject, text: mail.text, html: mail.html }),
  });
  if (!res.ok) {
    console.error("[mail] Resend error", res.status, await res.text().catch(() => ""));
  }
}
