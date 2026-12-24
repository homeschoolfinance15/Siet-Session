"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/select";
import { saveBrandColorAction, saveLogoAction, saveOrgAction } from "@/lib/actions/settings";
import { DEFAULT_BRAND_COLOR, isReadableBrandColor, TIME_ZONES } from "@/lib/org-defaults";

type SaveResult = { ok: boolean; error?: string; message?: string };

function useSave() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const save = (action: () => Promise<SaveResult>, onError?: () => void) =>
    start(async () => {
      const r = await action();
      if (!r.ok) {
        toast.error(r.error);
        onError?.();
        return;
      }
      toast.success(r.message);
      router.refresh();
    });
  return { pending, save };
}

type OrgValues = { orgName: string; orgAddress: string; appName: string; mailFromName: string; childIdLabel: string; staffTerm: string; timeZone: string };

export function OrgSettings({ initial }: { initial: OrgValues }) {
  const [v, setV] = useState(initial);
  const { pending, save } = useSave();
  const text = (key: keyof OrgValues) => ({ id: key, value: v[key], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [key]: e.target.value }) });
  return (
    <Card>
      <CardHeader>
        <CardTitle>Names and terms</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="orgName" label="Organization name" required hint="Printed on session notes and invoices.">
            <Input {...text("orgName")} maxLength={120} />
          </Field>
          <Field id="orgAddress" label="Address" hint="Printed at the top of session notes.">
            <Input {...text("orgAddress")} maxLength={200} />
          </Field>
          <Field id="appName" label="App name" required hint="Shown at the top of the app, in emails and on the phone's home screen.">
            <Input {...text("appName")} maxLength={40} />
          </Field>
          <Field id="mailFromName" label="Sender name on emails" hint="Leave blank to use the name set up with your email address.">
            <Input {...text("mailFromName")} maxLength={80} />
          </Field>
          <Field id="childIdLabel" label="What you call the child's ID number" required hint="For example NYC ID or Student ID.">
            <Input {...text("childIdLabel")} maxLength={24} />
          </Field>
          <Field id="staffTerm" label="What you call your teachers" required hint="For example SEIT, or Itinerant teacher. Used in “SEIT Session Note”.">
            <Input {...text("staffTerm")} maxLength={24} />
          </Field>
          <Field id="timeZone" label="Time zone" hint="Used for signing times and for “today”.">
            <NativeSelect id="timeZone" value={v.timeZone} onChange={(e) => setV({ ...v, timeZone: e.target.value })}>
              {TIME_ZONES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </div>
        <Button className="w-fit" disabled={pending} onClick={() => save(() => saveOrgAction(v as Parameters<typeof saveOrgAction>[0]))}>
          {pending && <Loader2 className="animate-spin" />} Save
        </Button>
      </CardContent>
    </Card>
  );
}

/** Scales a picture down and re-encodes it as a PNG, so any PNG, JPG or WebP works in the printed notes. */
async function toLogoPng(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  for (const max of [900, 500, 250]) {
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bmp.width * scale));
    canvas.height = Math.max(1, Math.round(bmp.height * scale));
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL("image/png");
    if (url.length < 1_300_000) return url;
  }
  throw new Error("too large");
}

export function LogoSettings({ src }: { src: string | null }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const { pending, save } = useSave();
  const onPick = async () => {
    const file = fileRef.current?.files?.[0];
    if (!file) return;
    let url: string;
    try {
      url = await toLogoPng(file);
    } catch {
      toast.error("That picture couldn't be used. Try a PNG or JPG.");
      return;
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
    save(() => saveLogoAction(url));
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle>Logo</CardTitle>
        <CardDescription>Shown on the sign-in page, in the app, on the phone&apos;s home screen and at the top of session notes.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center gap-4">
        <div className="flex h-24 w-40 items-center justify-center rounded-lg border bg-white p-3">
          {src ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={src} alt="Current logo" className="max-h-full max-w-full object-contain" />
          ) : (
            <span className="text-sm text-muted-foreground">No logo</span>
          )}
        </div>
        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" tabIndex={-1} aria-label="Logo file" onChange={onPick} />
        <div className="flex gap-2">
          <Button variant="outline" disabled={pending} onClick={() => fileRef.current?.click()}>
            {pending ? <Loader2 className="animate-spin" /> : <Upload />} {src ? "Replace logo" : "Upload logo"}
          </Button>
          {src && (
            <Button variant="ghost" disabled={pending} onClick={() => confirm("Remove the logo?") && save(() => saveLogoAction(null))}>
              <Trash2 /> Remove
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

export function BrandColorSettings({ color }: { color: string | null }) {
  const [value, setValue] = useState(color ?? DEFAULT_BRAND_COLOR);
  const { pending, save } = useSave();
  const readable = isReadableBrandColor(value);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Color</CardTitle>
        <CardDescription>Used for buttons and links in the app, and for the headings on session notes.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <Field id="brandColor" label="Main color" error={readable ? undefined : "This color is too light to read white text on. Choose a darker one."}>
          <div className="flex items-center gap-3">
            <input
              id="brandColor"
              type="color"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              className="h-11 w-16 cursor-pointer rounded-md border border-input bg-card p-1"
            />
            <span className="inline-flex h-11 items-center rounded-md px-4 text-sm font-medium text-white" style={{ backgroundColor: value }}>
              Example button
            </span>
          </div>
        </Field>
        <div className="flex gap-2">
          <Button disabled={pending || !readable || value === color} onClick={() => save(() => saveBrandColorAction(value))}>
            {pending && <Loader2 className="animate-spin" />} Save
          </Button>
          {color && (
            <Button
              variant="ghost"
              disabled={pending}
              onClick={() => {
                setValue(DEFAULT_BRAND_COLOR);
                save(() => saveBrandColorAction(null));
              }}
            >
              Use the standard color
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
