# SEIT Session Notes

A mobile-first web app where SEIT teachers log sessions and complete a
**SEIT Session Note** for each one. A teacher types or dictates what happened, AI
(Google Gemini, server-side only) fills in the structured form, and the teacher reviews, edits and
signs. The signed note is saved as a PDF laid out like the paper form, which can be downloaded or
shared. Admins approve teachers and oversee everything.

Each organization runs its own copy, and sets its name, logo, color, terms, time zone, invoice and
forms in **Settings**. Nothing about a particular organization is in the code.

- **Stack:** Next.js 16 (App Router, TypeScript) · PostgreSQL + Prisma · Tailwind CSS v4 + shadcn-style components · Zod · `@google/genai` · `pdf-lib` · Vercel Blob (private)
- **Hosting:** Vercel. Postgres from Neon via the Vercel Marketplace, a private Blob store, Vercel Cron, and Resend for email.

---

## Contents

1. [What's in the app](#whats-in-the-app)
2. [Run it locally](#run-it-locally)
3. [Environment variables](#environment-variables)
4. [Deploy to Vercel, step by step](#deploy-to-vercel-step-by-step)
5. [Tests](#tests)
6. [How things work](#how-things-work)
7. [Project layout](#project-layout)

---

## What's in the app

| Teachers | Admins |
| --- | --- |
| Sign up → "Waiting for admin approval" until approved | First admin is created from `ADMIN_EMAIL` / `ADMIN_PASSWORD` |
| Children: profile, ID number (duplicate warning; Settings has the name for it, such as NYC ID), DOB, site, IEP mandate (direct and indirect, half steps like 7.5 allowed), IEP goals, documents (PDF/images/DOCX up to 20 MB), and signed copies of the organization's forms for each child (PDF or photo, Documents tab) | Approve, reject, disable or re-enable users; promote or demote admins |
| Sessions: date, start and end time, site → **Draft** → **Signed** (locked) | See every teacher, child and session, with filters |
| **First attend form** for each child: the date of the first session. By default (Settings can make it a reminder only, rename it, or turn it off) a teacher can't start session notes for a child until it's submitted. Children who already have sessions aren't blocked; the teacher sees a reminder, with the earliest session date filled in | Submit or correct the first attend form for any child |
| Describe the session by **typing** or **voice** (multiple clips, pause, re-record, playback). Voice is only transcribed, and the transcript stays editable | Reassign a child to another teacher |
| **AI fill** turns the description into the form. AI-filled fields stay highlighted until the teacher confirms or edits them, a checklist shows missing items, and teacher edits are never silently overwritten | Settings, in five tabs. **Organization:** name, address, app name, email sender name, terms, time zone, logo, color. **Session note:** wording, sections, choices, what must be filled in before signing, and what the teacher certifies, with a preview. **Invoice**, **Forms:** see below. **AI and recordings:** Gemini API key (encrypted, only the last 4 characters shown), model picker, Test connection, audio retention |
| The form can always be filled in by hand, with no AI needed | Audit log viewer |
| **Collaboration log** in the session note: one entry per conversation, with who (parent, teacher, other school personnel, or a related services provider and which kind), the goal or goals discussed (at least one), and a short description. Notes signed before the log keep their original collaboration section | |
| **Session narrative** card (bottom of the session page, after the form): **Build narrative** writes it from the form's answers with fixed rules (no AI); the teacher edits and approves it. Printed as the last section of the PDF (above the signature) when the note is signed; edit, rebuild or delete it while the note is a draft, and through Amend after signing | Add children for any teacher; edit details, goals and documents; delete children, drafts and signed notes (type `DELETE`) |
| Delete own sessions, drafts and signed notes (signed: type `DELETE`), from the session page or the trash icon in the child's Sessions list; delete own children that have no signed notes (type the name); edit a document's label/category or delete it | |
| Review → sign by drawing, typing, or a saved signature → PDF that looks like the paper form | ZIP export of signed PDFs, with a CSV manifest (includes each session's direct/indirect type and hours, for billing) |
| **Forms** page: open, print or download the organization's blank forms and policies | **Settings → Forms:** add any form for children, for teachers or for everyone, with or without a blank copy, and choose which need a signed copy back |
| Upload their own signed copy of each teacher form that needs one (dashboard reminder until it's there, then under Profile). It never blocks other work | See, add or remove any teacher's signed forms; the Teachers list marks who has some missing |
| Download, share the file through the phone's share sheet, or create a private link that expires and can be revoked | |
| Amend a signed note: a new version that supersedes the original once it's signed | |
| **Invoice** on the child's Sessions tab: choose a month or a week and print the organization's invoice filled in from the signed sessions, with signature lines left blank to sign by hand | The same for any child, with separate forms per teacher. **Settings → Invoice:** use the built-in NYC DOE SEIT Service Form, or upload a blank PDF and mark once where each item is printed |

---

## Run it locally

Requirements: Node 20+ and PostgreSQL 15+.

```bash
npm install
```

```bash
cp .env.example .env   # then fill in the values (see below)
```

```bash
npm run db:migrate
```

```bash
GEMINI_MOCK=1 npm run dev
```

Open http://localhost:3000 and sign in with `ADMIN_EMAIL` / `ADMIN_PASSWORD`. The first admin is
created automatically on first request. Sign up as a teacher in another browser and approve them
from **Admin → Teachers**.

- Without `BLOB_READ_WRITE_TOKEN`, files are stored on local disk in `.data/storage`. This is for development only and is refused on Vercel.
- Without `RESEND_API_KEY`, emails (approval notices, password resets) are printed to the server console.
- With `GEMINI_MOCK=1`, AI parsing and transcription use a deterministic stand-in, so you can try the whole flow without a Gemini key. Mock mode can't be turned on in a production deployment. To use real Gemini, leave it unset and add a key in **Admin → Settings**.
- `npm run pdf:sample` writes sample PDFs to `.data/` so you can check the PDF layout.

---

## Environment variables

| Variable | Required | What it's for |
| --- | --- | --- |
| `DATABASE_URL` | ✅ | Pooled Postgres URL (Neon sets it). Used by the app at runtime. Also accepted: `POSTGRES_PRISMA_URL`, `POSTGRES_URL`, or any `<PREFIX>_DATABASE_URL` (a store connected with a custom prefix). |
| `DATABASE_URL_UNPOOLED` | recommended | Direct (non-pooled) Postgres URL (Neon sets it). Used by `prisma migrate deploy`. Also accepted: `POSTGRES_URL_NON_POOLING` or `<PREFIX>_DATABASE_URL_UNPOOLED`. Falls back to the pooled URL. |
| `ENCRYPTION_KEY` | ✅ | Any random string of at least 32 characters (a password generator is fine), or 32 random bytes in base64. Encrypts the Gemini API key at rest (AES-256-GCM). **If you change it, re-enter the Gemini key.** |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | ✅ | The first admin account. Only used while there is no admin yet. Change the password after the first sign-in. |
| `BLOB_READ_WRITE_TOKEN` | ✅ on Vercel | Set automatically when you connect a **private** Vercel Blob store. |
| `CRON_SECRET` | ✅ on Vercel | Random string. Vercel Cron sends it as a bearer token to `/api/cron/cleanup`. |
| `RESEND_API_KEY` | recommended | Email via Resend. Without it, emails are only logged. |
| `MAIL_FROM` | recommended | Sender, e.g. `Session Notes <notes@your-domain.org>`. The domain must be verified in Resend. The sender name in Settings, if set, replaces the name here. |
| `APP_URL` | optional | Public base URL used in emails and share links, e.g. `https://notes.your-domain.org`. On Vercel it falls back to the deployment URL. |
| `AUTH_SECRET` | optional | Not used by this app's auth. Sessions are random 256-bit tokens stored only as SHA-256 hashes, so no signing secret is needed. Safe to set; it is ignored. |
| `GEMINI_MOCK` | dev/test only | `1` turns on mock AI. Ignored when `VERCEL_ENV=production`. |
| `TEST_DATABASE_URL` | tests | Separate database for integration tests (put it in `.env.test`). |

Generate secrets:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Upstash isn't needed: rate limits and login lockouts are stored in Postgres, which keeps all state in one place on serverless.

---

## Deploy to Vercel, step by step

> **Rule:** Preview deployments must never touch production data. Production and Preview each get
> their **own database and their own Blob store**.

### 1. Import the project

1. Push this repository to GitHub.
2. In Vercel: **Add New → Project** → import the repo. Keep the detected Next.js settings. The `build` script already runs `prisma generate`, `prisma migrate deploy` and `next build` (through `scripts/prisma.mjs`, which finds the database variables), so migrations are applied on every deploy.
3. Don't deploy yet. Set up storage first.

### 2. Postgres (Neon via the Vercel Marketplace)

1. Project → **Storage → Create Database → Neon (Postgres)**. Choose a US East region close to your functions (e.g. `iad1`).
2. Connect it to the project for **Production**. Vercel adds `DATABASE_URL` (pooled) and `DATABASE_URL_UNPOOLED` (direct).
3. For **Preview**, in the Neon integration settings turn on **"Create a branch for each preview deployment"**. That way every preview gets its own throwaway database branch. Alternatively, create a second Neon database and connect it to **Preview** only.
4. Make sure the Production database's variables are scoped to **Production only** (Settings → Environment Variables).

### 3. Private Blob storage (two stores)

1. Project → **Storage → Create → Blob**, name it `seit-notes-prod`, choose **Private** access, and connect it to **Production** only.
2. Create a second **private** store, `seit-notes-preview`, and connect it to **Preview** (and Development, if you use `vercel dev`).
3. Each connection sets `BLOB_READ_WRITE_TOKEN` for its environments. Files are never public. The app serves them through authenticated routes or 5-minute presigned URLs.

### 4. Environment variables

Under Settings → Environment Variables, add the variables below. Use different values for **Production** and **Preview** where it matters:

- `ENCRYPTION_KEY` (different for each environment)
- `ADMIN_EMAIL`
- `ADMIN_PASSWORD`
- `CRON_SECRET`
- `RESEND_API_KEY`
- `MAIL_FROM`
- `APP_URL` (Production only, your custom domain)

### 5. Email (Resend)

1. Create a Resend account, then **add and verify your domain** (it gives you DNS records to add).
2. Create an API key and set `RESEND_API_KEY` and `MAIL_FROM` in Vercel.

### 6. Deploy and set up

1. Deploy. The build applies migrations.
2. Sign in with `ADMIN_EMAIL` / `ADMIN_PASSWORD`, then change the password under **Profile**.
3. **Admin → Settings → Organization**: enter the name, address, terms and time zone, and upload a logo. Check the wording, choices and signing rules under **Session note**. Then add your forms under **Forms**, and choose or upload an invoice under **Invoice**.
4. **Admin → Settings → AI and recordings**:
   1. Paste the Gemini API key from Google AI Studio. It's validated, encrypted and stored, and only the last 4 characters are ever shown again.
   2. Pick a model; a Flash model is pre-selected.
   3. Click **Test connection**.
   4. Choose the audio retention policy (default: audio is deleted right after transcription).
5. Teachers sign up at `/signup`. You approve them under **Admin → Teachers**, and they get an email when approved.

### 7. Cron

`vercel.json` schedules `GET /api/cron/cleanup` daily (07:17 UTC). Vercel sends `Authorization: Bearer $CRON_SECRET` automatically once `CRON_SECRET` is set. The job:

- deletes audio past its retention period, or leftover audio from transcriptions that didn't finish
- deletes share links that expired or were revoked more than 90 days ago
- removes expired login sessions, reset tokens and rate-limit rows

Each run is written to the audit log.

### Troubleshooting the build

**`Error: Environment variable not found: DATABASE_URL_UNPOOLED` (P1012)**, or
**`✖ No database is configured for the "preview" environment`**: the deployment's environment has no
database connected. Usually this is a Preview deployment while Neon is connected to Production only.
Go to Project → **Storage**, open the Neon database (or create a second one for Preview) and
connect it to the environment named in the error, then **Redeploy**. If you connected the store with
a custom prefix (e.g. `STORAGE_`), that's fine: `STORAGE_DATABASE_URL` and
`STORAGE_DATABASE_URL_UNPOOLED` are picked up automatically.

Environment variables only apply to deployments built *after* they're set, so always redeploy after
connecting storage.

### Function limits used

- AI routes (`/api/sessions/[id]/ai/*`) have `maxDuration = 120`. Recordings larger than about 14 MB go through the Gemini Files API instead of being sent inline.
- The ZIP export (`/api/admin/export`) streams one file at a time with `maxDuration = 300`, and is capped at 2,000 notes per export (narrow the filters for more).
- Uploads go straight from the browser to Blob, after the server issues a token and checks ownership. Files never pass through a function.

---

## Tests

```bash
npm run test:unit
```

This runs the unit tests and the PDF snapshot test. It needs no database.

```bash
npm test
```

This runs the unit tests, the PDF snapshot and the integration authorization tests. The integration tests need `TEST_DATABASE_URL` in `.env.test` pointing at an empty, migrated database:

```bash
echo 'TEST_DATABASE_URL="postgresql://user:pass@localhost:5432/seit_test"' > .env.test
```

```bash
DATABASE_URL="postgresql://user:pass@localhost:5432/seit_test" DATABASE_URL_UNPOOLED="postgresql://user:pass@localhost:5432/seit_test" npx prisma migrate deploy
```

The end-to-end happy path (Playwright, phone viewport) runs against a dev server in mock-AI mode. Point `.env` at a disposable database first, because it creates real users:

```bash
npx playwright install chromium
```

```bash
npm run test:e2e
```

What's covered:

- **Unit:**
  - schema validation and coercion
  - signing rules (blocking errors and soft warnings), standard and changed in Settings
  - the organization's session note form: storage, choices, AI schema and narrative
  - AI merge (teacher edits are never overwritten)
  - redaction of child identifiers, including in goal text
  - the Gemini `responseSchema` stays in sync with the Zod schema
  - authorization scopes
  - encryption
  - file naming
- **PDF snapshot:** the text layer and its positions for a filled, signed note; overflow onto page 2 with a repeated header; amendment marking. If you change the layout on purpose, check `npm run pdf:sample`, then run `npx vitest run tests/pdf -u`.
- **Authorization (integration):**
  - anonymous, pending and disabled users are blocked
  - another teacher gets 404, not 403
  - admins can't sign for teachers, and teachers can't export
  - signing locks the note
  - the PDF hash matches
  - share links and amendments are limited to the owner or an admin
  - the server re-validates before signing
- **E2E:** sign up → admin approves → add child and goal → new session → describe → AI fill → sign → download PDF → admin sees the teacher, the child and the signed note.

---

## How things work

**Auth.** Email and password with bcrypt (cost 12). Database sessions use a random 256-bit token in an `httpOnly`, `SameSite=Lax`, `Secure` cookie, and only its SHA-256 hash is stored. Sessions last 30 days and slide forward with use. After 5 failed logins the account locks for 15 minutes, and logins are rate-limited per IP and per email. Disabling a user ends all their sessions immediately. Every server action and route handler checks permissions on the server, and records outside your scope return 404.

**Scoping.** Teachers see only their own children and sessions. Admins see everything. A teacher's signed form is visible only to that teacher and admins. Only the teacher who owns a session can edit or sign it, because signing is a personal certification. When a child is reassigned, the new teacher gets the profile, goals and documents. Past sessions stay with the teacher who ran them.

**AI.**
- Gemini is called only from the server, using `responseSchema` structured output.
- The child's name, ID number and DOB are never sent:
  - the description is redacted
  - IEP goal texts are redacted too
  - only goal IDs, areas, session times and the mandate go in the context
- Output is validated with Zod. If it fails, the model is retried once with the errors, then the app falls back gracefully and the teacher fills the form by hand.
- The transcript, the raw JSON and the model name are saved.
- Voice recordings are converted to 16 kHz mono WAV in the browser (no ffmpeg needed), transcribed, and deleted by default.

**Signing.**
1. The editor flushes the autosave.
2. The server re-validates the note with the same rules as the form.
3. It renders the PDF, stores the PDF and the signature PNG under `children/{childId}/sessions/{YYYY-MM-DD}_{HHmm}_{sessionId}/note_v{n}.pdf` and records its SHA-256.
4. It locks the note with a conditional update, so an autosave racing the signature can't change what was signed.

The download name is `{LastName}_{FirstName}_SEIT_Note_{YYYY-MM-DD}_{HHmm}.pdf`, with `_v{n}` added for amendments.

**Deleting.** A session can be deleted by its teacher or an admin; a signed note needs `DELETE` typed to confirm, and a note with a newer amendment can't be deleted until the amendment is. Every deletion is in the audit log. Amendments keep the original, marked "Superseded".

**Organization settings.** One row in `AppSettings` holds them. `lib/org.ts` reads it once per request, and `OrgProvider` hands browser components the few values they need. The logo is kept in the database and served from `/branding/*`, which also draws the phone icons. Settings apply to new notes and forms; a signed note keeps the PDF it was signed with. When this version is installed over an older one, the migration carries over the settings and signed forms that used to be fixed in the code.

**Session note settings.** `lib/schema/note-form.ts` holds the standard form and everything an organization can change: section names, instructions and visibility, 13 lists of choices, 15 signing rules, and the title, certification and reminder that are printed. Only the differences are stored (`AppSettings.noteForm`).
- The editor, the signing check, the narrative, the AI (its response schema and the names of the choices) and the PDF all read the same form.
- Choices are stored by key, so renaming one also updates open drafts. A removed choice or a hidden section stays on drafts that already use it.
- Signing saves the form with the note (`Session.noteForm`), so a signed note keeps the wording it was signed with. Notes signed before this was a setting use the standard form.
- Fixed: the session details at the top (times, type, format, make-up, shortened), the goal section, and the labels inside a section.

**Invoice.** Built on request from current signed notes (drafts and superseded versions are left out) and not stored. The organization chooses one of:
- **The built-in SEIT Service Form**, ten sessions per page. The provider printed on it is the organization name; the preschool code comes from Settings → Invoice and prints as a blank line until it's set. The IEP's group size and language aren't stored in the app, so those header lines are left blank.
- **Its own PDF** (up to 3 MB and 5 pages). The upload is flattened to a plain background, and the admin places items on it: once per form (names, ID, period, totals, fixed text) or once per session line (date, times, type, location and so on). Sessions that don't fit continue on another copy. A PDF locked against changes has to be printed to a new PDF first.

**Audit log.** The log covers:
- logins and failed logins
- signups and approvals
- user changes
- children, goals and documents (including views and downloads)
- organization forms and invoices (add, change, download, delete) and signed copies (upload, view, download, delete)
- session creation, AI parsing and transcription, signing, amendments, PDF views and downloads
- share link creation, revocation and access
- invoices opened for printing
- settings changes
- exports
- cron runs

---

## Project layout

```
app/
  (public)/            login, signup, forgot/reset password
  (app)/               signed-in area (dashboard, children, sessions, profile, admin/*)
  api/                 uploads, files, autosave, AI, PDF, export, cron
  branding/            the organization's logo and icons
  s/[token]/           public share-link page + PDF
lib/
  auth/                password hashing, DB sessions, data-access guards
  ai/                  Gemini client, prompts, responseSchema, redaction, merge, mock
  org.ts               the organization's settings, with defaults in org-defaults.ts
  invoice/             uploaded invoices: preparing the PDF, item layout, filling it in
  pdf/                 the PDF generator (geometry measured from the paper form)
  schema/              session note Zod schema, paper-form labels, field paths
  storage/             StorageDriver interface, Vercel Blob (private) + local drivers
  validation/          Zod schemas, signing rules
  actions/             server actions
components/            UI (form controls, editor, signature pad, dialogs)
prisma/                schema + migrations
assets/                fonts (Liberation Sans, DejaVu Sans) used by the PDF
tests/                 unit, pdf, integration, e2e
```
