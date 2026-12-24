"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/admin/settings", label: "Organization" },
  { href: "/admin/settings/session-note", label: "Session note" },
  { href: "/admin/settings/invoice", label: "Invoice" },
  { href: "/admin/settings/forms", label: "Forms" },
  { href: "/admin/settings/ai", label: "AI and recordings" },
];

export function SettingsNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Settings" className="-mx-4 mb-5 overflow-x-auto px-4">
      <ul className="flex min-w-max gap-1 rounded-lg bg-muted p-1 sm:w-fit">
        {LINKS.map((l, i) => {
          const active = i === 0 ? pathname === l.href : pathname.startsWith(l.href);
          return (
            <li key={l.href}>
              <Link
                href={l.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex h-9 items-center rounded-md px-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {l.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
