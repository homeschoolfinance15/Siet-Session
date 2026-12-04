import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const alertVariants = cva("relative w-full rounded-lg border px-4 py-3 text-sm [&>svg]:size-4 flex gap-3 items-start [&>svg]:mt-0.5 [&>svg]:shrink-0", {
  variants: {
    variant: {
      default: "bg-card text-foreground",
      destructive: "border-destructive/40 bg-destructive/5 text-destructive",
      warning: "border-draft/50 bg-draft-bg text-draft-fg",
      success: "border-signed/40 bg-signed-bg text-signed-fg",
      info: "border-ai-border bg-ai-bg text-ai-fg",
    },
  },
  defaultVariants: { variant: "default" },
});

export function Alert({ className, variant, ...props }: React.ComponentProps<"div"> & VariantProps<typeof alertVariants>) {
  return <div role="alert" className={cn(alertVariants({ variant }), className)} {...props} />;
}
