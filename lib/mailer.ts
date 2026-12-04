import "server-only";

export type Mail = { to: string | string[]; subject: string; text: string; html?: string };

/**
 * Pluggable mailer. Uses Resend's HTTP API when RESEND_API_KEY is set,
 * otherwise logs to the console (development).
 */
export async function sendMail(mail: Mail): Promise<void> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.MAIL_FROM || "Almond Tree SEIT Notes <onboarding@resend.dev>";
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
