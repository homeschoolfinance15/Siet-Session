"use client";
import * as React from "react";
import { Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert } from "@/components/ui/alert";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/**
 * A delete button with a confirmation dialog. With `confirmText`, the user must type it
 * (e.g. the child's name, or DELETE) before the button turns on.
 */
export function DeleteDialog({
  label,
  title,
  description,
  confirmText,
  confirmLabel = "Delete permanently",
  onConfirm,
  size = "sm",
  variant = "outline",
  iconOnly = false,
}: {
  label: string;
  title: string;
  description: React.ReactNode;
  confirmText?: string;
  confirmLabel?: string;
  /** Returns an error message to show, or nothing on success. */
  onConfirm: (typed: string) => Promise<string | void>;
  size?: "sm" | "default";
  variant?: "outline" | "ghost" | "destructive";
  /** Show just the trash icon (label becomes the accessible name). */
  iconOnly?: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  const [typed, setTyped] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [pending, start] = React.useTransition();
  const matches = !confirmText || typed.trim().replace(/\s+/g, " ").toLowerCase() === confirmText.toLowerCase();

  function onOpenChange(v: boolean) {
    setOpen(v);
    if (!v) {
      setTyped("");
      setError(null);
    }
  }

  return (
    <>
      <Button
        type="button"
        size={iconOnly ? "icon" : size}
        variant={variant}
        aria-label={iconOnly ? label : undefined}
        title={iconOnly ? label : undefined}
        className={variant === "destructive" ? undefined : "text-destructive hover:text-destructive"}
        onClick={() => setOpen(true)}
      >
        <Trash2 /> {!iconOnly && label}
      </Button>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription asChild>
              <div className="flex flex-col gap-2">{description}</div>
            </DialogDescription>
          </DialogHeader>
          {confirmText && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="delete-confirm">
                Type <span className="font-semibold">{confirmText}</span> to confirm
              </Label>
              <Input id="delete-confirm" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoFocus />
            </div>
          )}
          {error && <Alert variant="destructive">{error}</Alert>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={!matches || pending}
              onClick={() =>
                start(async () => {
                  setError(null);
                  const err = await onConfirm(typed);
                  if (err) setError(err);
                  else onOpenChange(false);
                })
              }
            >
              {pending ? <Loader2 className="animate-spin" /> : <Trash2 />} {confirmLabel}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
