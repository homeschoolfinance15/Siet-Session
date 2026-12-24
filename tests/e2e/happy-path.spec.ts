import { expect, test, type Page } from "@playwright/test";

/**
 * Definition of done: a teacher on a phone goes from sign-up to a signed, downloaded note,
 * and the admin can see the teacher, the child and the signed note.
 */
const stamp = Date.now();
const teacher = { name: `E2E Teacher ${stamp}`, email: `e2e-${stamp}@example.com`, password: "E2E-Teacher-Pass-1" };
const child = { first: "Avi", last: `Tester${stamp % 100000}`, nycId: String(stamp).slice(-9) };
const adminEmail = process.env.ADMIN_EMAIL!;
const adminPassword = process.env.ADMIN_PASSWORD!;

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

test("teacher signs a note end to end; admin sees it", async ({ browser, page }) => {
  test.skip(!adminEmail || !adminPassword, "ADMIN_EMAIL / ADMIN_PASSWORD must be set");

  // 1. Sign up → waiting for approval
  await page.goto("/signup");
  await page.getByLabel("Full name").fill(teacher.name);
  await page.getByLabel("Email").fill(teacher.email);
  await page.getByLabel("Password").fill(teacher.password);
  await page.getByRole("button", { name: /Create account/ }).click();
  await expect(page.getByText(/waiting for admin approval/i)).toBeVisible();

  // 2. Admin approves
  const adminCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const admin = await adminCtx.newPage();
  await signIn(admin, adminEmail, adminPassword);
  await admin.goto(`/admin/teachers?status=PENDING&q=${encodeURIComponent(teacher.email)}`);
  await admin.getByRole("button", { name: "Approve" }).click();
  await expect(admin.getByText("Approved").first()).toBeVisible();

  // 3. Teacher adds a child with an IEP goal
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/dashboard/);
  await page.goto("/children/new");
  await page.getByLabel("First name").fill(child.first);
  await page.getByLabel("Last name").fill(child.last);
  await page.getByLabel("NYC ID #").fill(child.nycId);
  await page.getByLabel("Date of birth").fill("2021-04-05");
  await page.locator("#mandateFrequency").fill("7");
  await page.getByRole("button", { name: "Direct: half more", exact: true }).click();
  await page.locator("#mandateMinutes").fill("30");
  await page.getByRole("button", { name: "Add child" }).click();
  await page.waitForURL(/tab=details/);
  await expect(page.getByText("7.5 x 30 min / wk").first()).toBeVisible();
  await page.locator("#goal-area").selectOption("social_emotional");
  await page.locator("#goal-text").fill("Will take turns with a peer during play for 3 exchanges.");
  await page.getByRole("button", { name: "Add goal" }).click();
  await expect(page.getByText("Will take turns with a peer")).toBeVisible();

  // 4. New session → describe → AI fills the form
  await page.goto(page.url().replace(/\?.*/, "?tab=sessions"));
  // The first attend form comes first: no notes until it's submitted
  await expect(page.getByText("First attend form", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "New session" })).toHaveCount(0);
  await page.getByLabel("Date of first session").fill("2026-11-02");
  await page.getByRole("button", { name: "Submit", exact: true }).click();
  await expect(page.getByText("First attend form: 11/02/2026")).toBeVisible();
  await page.getByRole("button", { name: "New session" }).click();
  await page.locator("#startTime").fill("10:00");
  await page.locator("#endTime").fill("10:30");
  await page.getByRole("button", { name: "Create session" }).click();
  await page.waitForURL(/\/sessions\//);
  await page
    .getByLabel("Session description")
    .fill(`${child.first} and I did table work one on one. I modeled taking turns with a peer and he took 4 out of 5 turns with a verbal prompt, minimal support. He was engaged. Progress is emerging. Next time I'll bring turn-taking cards.`);
  await page.getByRole("button", { name: "Fill out form" }).click();
  await expect(page.getByText("Review the AI draft")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: /Confirm all/ }).click();

  // 4b. Log a collaboration: an unfinished entry blocks signing
  await page.getByRole("button", { name: "Add collaboration" }).click();
  await page.getByLabel("Who did you communicate with?").selectOption({ label: "Related services provider" });
  await page.getByRole("button", { name: "Review & sign" }).click();
  await expect(page.getByRole("button", { name: "Choose at least one goal you discussed" })).toBeVisible();
  await page.getByLabel("Which related services provider?").selectOption({ label: "Speech therapist" });
  await page.getByLabel(/Which goals did you discuss/).selectOption({ index: 1 });
  await expect(page.getByRole("button", { name: /Remove goal: Will take turns/ })).toBeVisible();
  await page.getByLabel("Short description of what you discussed").fill("Agreed to use the same turn-taking cue.");

  // 4c. The narrative comes after the form, so it's built once everything is filled in
  const build = page.getByRole("button", { name: "Build narrative" });
  const buildBox = (await build.boundingBox())!;
  const lastSection = (await page.locator('[id^="sec-"]').last().boundingBox())!;
  expect(buildBox.y).toBeGreaterThan(lastSection.y + lastSection.height);
  await build.click();
  await expect(page.getByRole("textbox", { name: "Session narrative" })).not.toBeEmpty();
  await page.getByRole("button", { name: "Approve & save" }).click();
  await expect(page.getByText("Narrative saved")).toBeVisible();

  // 5. Review & sign
  await page.getByRole("button", { name: "Review & sign" }).click();
  const anyway = page.getByRole("button", { name: /Continue to sign anyway/ });
  if (await anyway.isVisible().catch(() => false)) await anyway.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Sign session note")).toBeVisible();
  const pad = dialog.locator("canvas");
  const box = (await pad.boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + box.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 30; i++) await page.mouse.move(box.x + 20 + i * 7, box.y + box.height / 2 - Math.sin(i / 3) * 25);
  await page.mouse.up();
  // Certification # and title aren't asked at sign-up; they're typed once here and remembered.
  await dialog.getByLabel("SEIT certification #").fill("1234567");
  await dialog.getByLabel("Title").fill("SEIT");
  await dialog.getByText("I certify that I provided this session as recorded.").click();
  await dialog.getByRole("button", { name: /Sign & lock/ }).click();
  await expect(page.getByText("Signed note", { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("textbox", { name: "Child's performance / data" })).toBeDisabled();
  await expect(page.getByLabel("Which related services provider?")).toHaveValue("speech_therapist");
  await expect(page.getByLabel("Which related services provider?")).toBeDisabled();

  // 6. Download the PDF
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Download" }).click()]);
  expect(download.suggestedFilename()).toMatch(new RegExp(`^${child.last}_${child.first}_SEIT_Note_\\d{4}-\\d{2}-\\d{2}_1000\\.pdf$`));

  // 6b. The certification # and title were saved to the profile
  await page.goto("/profile");
  await expect(page.getByLabel("SEIT certification #")).toHaveValue("1234567");
  await expect(page.getByLabel("Title")).toHaveValue("SEIT");

  // 7. Admin sees the teacher, the child and the signed note
  await admin.goto(`/admin/teachers?q=${encodeURIComponent(teacher.email)}`);
  await admin.getByRole("link", { name: teacher.name }).click();
  await expect(admin.getByText(`${child.first} ${child.last}`).first()).toBeVisible();
  await admin.goto(`/admin/children?q=${child.last}`);
  await expect(admin.getByText(`Teacher: ${teacher.name}`)).toBeVisible();
  await admin.goto(`/admin/sessions?q=${child.last}&status=SIGNED`);
  await expect(admin.getByText(`${child.first} ${child.last}`)).toBeVisible();
  await admin.getByText(`${child.first} ${child.last}`).click();
  await expect(admin.getByText("Signed note", { exact: true })).toBeVisible();
  const pdf = await admin.request.get(admin.url().replace(/\/sessions\/(\w+).*/, "/api/sessions/$1/pdf"));
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  await adminCtx.close();
});
