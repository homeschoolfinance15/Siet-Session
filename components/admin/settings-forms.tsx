"use client";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { CheckCircle2, KeyRound, Loader2, PlugZap, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { NativeSelect } from "@/components/ui/select";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  clearGeminiKeyAction,
  loadModelsAction,
  saveAudioSettingsAction,
  saveGeminiKeyAction,
  saveModelAction,
  saveOrgAction,
  testConnectionAction,
} from "@/lib/actions/settings";

type Model = { name: string; displayName: string };

export function GeminiSettings({ last4, model, mock }: { last4: string | null; model: string | null; mock: boolean }) {
  const [key, setKey] = useState("");
  const [models, setModels] = useState<Model[] | null>(null);
  const [selected, setSelected] = useState(model ?? "");
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const hasKey = !!last4 || mock;

  const run = (fn: () => Promise<void>) => start(fn);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <KeyRound className="size-5" /> Gemini AI
        </CardTitle>
        <CardDescription>The key is encrypted at rest and never sent to browsers. Only the last 4 characters are shown.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {mock && <Alert variant="info">Test mode is on (GEMINI_MOCK=1): a built-in mock is used instead of Gemini.</Alert>}
        <div className="flex flex-col gap-2">
          <p className="text-sm">
            Current key: {last4 ? <code className="rounded bg-muted px-1.5 py-0.5">••••••••{last4}</code> : <span className="text-muted-foreground">not set</span>}
          </p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              type="password"
              autoComplete="off"
              placeholder={last4 ? "Paste a new key to replace it" : "Paste your Gemini API key"}
              value={key}
              onChange={(e) => setKey(e.target.value)}
              aria-label="Gemini API key"
            />
            <Button
              disabled={pending || !key}
              onClick={() =>
                run(async () => {
                  const r = await saveGeminiKeyAction(key);
                  if (r.ok) {
                    setKey("");
                    setModels(r.models ?? null);
                    if (r.model) setSelected(r.model);
                    toast.success(r.message);
                  } else toast.error(r.error);
                })
              }
            >
              {pending ? <Loader2 className="animate-spin" /> : null} Save key
            </Button>
          </div>
          {last4 && (
            <Button
              variant="link"
              className="h-auto w-fit p-0 text-destructive"
              disabled={pending}
              onClick={() => {
                if (!confirm("Remove the Gemini key? AI features will stop working until a new key is saved.")) return;
                run(async () => {
                  await clearGeminiKeyAction();
                  toast.success("Key removed");
                });
              }}
            >
              Remove key
            </Button>
          )}
        </div>

        <div className="flex flex-col gap-2">
          <Field id="gemini-model" label="Model" hint="A current “Flash” model is fast and works on the free tier.">
            <div className="flex flex-col gap-2 sm:flex-row">
              <NativeSelect id="gemini-model" value={selected} onChange={(e) => setSelected(e.target.value)} disabled={!hasKey}>
                {!models && selected && <option value={selected}>{selected}</option>}
                {!models && !selected && <option value="">Load models…</option>}
                {models?.map((m) => (
                  <option key={m.name} value={m.name}>
                    {m.displayName} ({m.name})
                  </option>
                ))}
              </NativeSelect>
              <Button
                variant="outline"
                disabled={pending || !hasKey}
                onClick={() =>
                  run(async () => {
                    const r = await loadModelsAction();
                    if (r.ok) {
                      setModels(r.models ?? []);
                      toast.success(`${r.models?.length ?? 0} models available`);
                    } else toast.error(r.error);
                  })
                }
              >
                <RefreshCw /> Load models
              </Button>
            </div>
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={pending || !selected || selected === model}
              onClick={() =>
                run(async () => {
                  const r = await saveModelAction(selected);
                  if (r.ok) toast.success(r.message);
                  else toast.error(r.error);
                })
              }
            >
              Save model
            </Button>
            <Button
              variant="outline"
              disabled={pending || !hasKey}
              onClick={() =>
                run(async () => {
                  setStatus(null);
                  const r = await testConnectionAction();
                  setStatus({ ok: r.ok, text: (r.ok ? r.message : r.error) ?? "" });
                })
              }
            >
              <PlugZap /> Test connection
            </Button>
          </div>
          {status && (
            <Alert variant={status.ok ? "success" : "destructive"}>
              {status.ok && <CheckCircle2 />}
              {status.text}
            </Alert>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

export function OrgSettings({ orgName, orgAddress }: { orgName: string; orgAddress: string }) {
  const [name, setName] = useState(orgName);
  const [address, setAddress] = useState(orgAddress);
  const [pending, start] = useTransition();
  return (
    <Card>
      <CardHeader>
        <CardTitle>Organization</CardTitle>
        <CardDescription>Printed in the header of every session-note PDF. The name is also the provider on the SEIT Service Form.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <Field id="orgName" label="Name">
          <Input id="orgName" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field id="orgAddress" label="Address">
          <Input id="orgAddress" value={address} onChange={(e) => setAddress(e.target.value)} />
        </Field>
        <Button
          className="w-fit"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await saveOrgAction({ orgName: name, orgAddress: address });
              if (r.ok) toast.success(r.message);
                  else toast.error(r.error);
            })
          }
        >
          Save
        </Button>
      </CardContent>
    </Card>
  );
}

export function AudioSettings({ keepAudio, retentionDays }: { keepAudio: boolean; retentionDays: number }) {
  const [keep, setKeep] = useState(keepAudio);
  const [days, setDays] = useState(String(retentionDays));
  const [pending, start] = useTransition();
  return (
    <Card>
      <CardHeader>
        <CardTitle>Voice recordings</CardTitle>
        <CardDescription>By default, recordings are deleted as soon as they are transcribed.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" className="mt-0.5 size-5 accent-[var(--primary)]" checked={keep} onChange={(e) => setKeep(e.target.checked)} />
          <span>Keep recordings after transcription (they are still deleted automatically after the retention period).</span>
        </label>
        <Field id="retention" label="Delete recordings after (days)" hint="Also applies to recordings whose transcription failed.">
          <Input id="retention" type="number" min={1} max={365} value={days} onChange={(e) => setDays(e.target.value)} className="w-28" />
        </Field>
        <Button
          className="w-fit"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await saveAudioSettingsAction({ keepAudio: keep, audioRetentionDays: Number(days) });
              if (r.ok) toast.success(r.message);
                  else toast.error(r.error);
            })
          }
        >
          Save
        </Button>
      </CardContent>
    </Card>
  );
}
