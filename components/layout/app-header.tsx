import Image from "next/image";
import Link from "next/link";
import { LogOut } from "lucide-react";
import { logoutAction } from "@/lib/actions/auth";
import { NavLinks } from "./nav-links";

export function AppHeader({ user }: { user: { name: string; role: "ADMIN" | "TEACHER" } }) {
  const isAdmin = user.role === "ADMIN";
  const links = isAdmin
    ? [
        { href: "/admin", label: "Overview", exact: true },
        { href: "/admin/teachers", label: "Teachers" },
        { href: "/admin/children", label: "Children" },
        { href: "/admin/sessions", label: "Sessions" },
        { href: "/admin/audit", label: "Audit log" },
        { href: "/admin/settings", label: "Settings" },
      ]
    : [
        { href: "/dashboard", label: "Dashboard", exact: true },
        { href: "/children", label: "Children" },
        { href: "/profile", label: "Profile" },
      ];
  return (
    <header className="sticky top-0 z-40 border-b bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-card/80">
      <div className="mx-auto flex h-14 max-w-5xl items-center gap-3 px-4 sm:px-6">
        <Link href="/" className="flex shrink-0 items-center gap-2" aria-label="Home">
          <Image src="/logo.png" alt="" width={48} height={30} />
          <span className="hidden text-sm font-semibold text-primary sm:inline">SEIT Notes</span>
        </Link>
        <div className="min-w-0 flex-1" />
        <span className="hidden max-w-40 truncate text-sm text-muted-foreground md:inline" title={user.name}>
          {user.name}
          {isAdmin && " · Admin"}
        </span>
        {isAdmin && (
          <Link href="/profile" className="hidden text-sm text-primary hover:underline md:inline">
            Profile
          </Link>
        )}
        <form action={logoutAction}>
          <button
            type="submit"
            className="inline-flex h-10 items-center gap-1.5 rounded-md px-3 text-sm text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <LogOut className="size-4" />
            <span className="hidden sm:inline">Sign out</span>
          </button>
        </form>
      </div>
      <NavLinks links={links} />
    </header>
  );
}
