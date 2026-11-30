"use client";

import { useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import { ChevronDown, LogOut, MapPin, Menu, Repeat } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Brand, SidebarNav, type NavLink } from "@/components/app/sidebar";
import { initials } from "@/lib/format";
import { homeFor, PAGES, ROLE_LABELS, type Role } from "@/lib/roles";

type ShellProps = {
  nav: NavLink[];
  user: { name: string; role: Role; roles: Role[] };
  instituteName: string;
  logoUrl?: string;
  campus: {
    canSwitch: boolean;
    current: string | null; // campus id, or null = all
    label: string;
    options: { id: string; name: string }[];
  };
  children: React.ReactNode;
};

const ALL = "all";

function titleFor(pathname: string, nav: NavLink[]): string {
  const fromNav = nav.find((n) => pathname === n.href || pathname.startsWith(n.href + "/"));
  if (fromNav) return fromNav.label;
  const page = Object.values(PAGES).find((p) => pathname === p.href || pathname.startsWith(p.href + "/"));
  return page?.label ?? "AR CRM";
}

export function AppShell({ nav, user, instituteName, logoUrl, campus, children }: ShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { update } = useSession();
  const [menuOpen, setMenuOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  async function switchCampus(value: string) {
    await update({ campusView: value === ALL ? null : value });
    startTransition(() => router.refresh());
    toast.success(value === ALL ? "Showing all campuses" : `Showing ${campus.options.find((c) => c.id === value)?.name}`);
  }

  async function switchRole(role: Role) {
    await update({ activeRole: role });
    toast.success(`You are now working as ${ROLE_LABELS[role]}`);
    router.push(homeFor(role));
    router.refresh();
  }

  const title = titleFor(pathname, nav);

  return (
    <div className="min-h-dvh bg-background">
      {/* Desktop sidebar */}
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r bg-sidebar lg:flex">
        <div className="flex h-16 items-center border-b px-4">
          <Brand name={instituteName} logoUrl={logoUrl} />
        </div>
        <div className="flex-1 overflow-y-auto p-3">
          <SidebarNav items={nav} />
        </div>
      </aside>

      {/* Phone menu */}
      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent side="left" className="w-72 p-0">
          <SheetHeader className="h-16 justify-center border-b px-4">
            <SheetTitle className="sr-only">Menu</SheetTitle>
            <Brand name={instituteName} logoUrl={logoUrl} />
          </SheetHeader>
          <div className="p-3">
            <SidebarNav items={nav} onNavigate={() => setMenuOpen(false)} />
          </div>
        </SheetContent>
      </Sheet>

      <div className="lg:pl-64">
        <header className="no-print sticky top-0 z-20 flex h-16 items-center gap-3 border-b bg-white/95 px-4 backdrop-blur sm:px-6">
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            onClick={() => setMenuOpen(true)}
            aria-label="Open menu"
          >
            <Menu className="size-6" />
          </Button>
          <h2 className="min-w-0 flex-1 truncate text-lg font-semibold text-foreground">{title}</h2>

          {campus.canSwitch ? (
            <Select value={campus.current ?? ALL} onValueChange={switchCampus} disabled={pending}>
              <SelectTrigger className="w-40 text-sm sm:w-48" aria-label="Campus">
                <MapPin className="size-4 text-muted-foreground" />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All campuses</SelectItem>
                {campus.options.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <span className="hidden items-center gap-1.5 rounded-full bg-accent px-3 py-1.5 text-sm font-medium text-primary sm:inline-flex">
              <MapPin className="size-4" />
              {campus.label}
            </span>
          )}

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="flex items-center gap-2 rounded-xl p-1 pr-2 text-left hover:bg-muted">
                <span className="flex size-9 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
                  {initials(user.name)}
                </span>
                <span className="hidden leading-tight md:block">
                  <span className="block text-sm font-medium text-foreground">{user.name}</span>
                  <span className="block text-xs text-muted-foreground">{ROLE_LABELS[user.role]}</span>
                </span>
                <ChevronDown className="hidden size-4 text-muted-foreground md:block" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuLabel>
                <p className="font-medium">{user.name}</p>
                <p className="text-xs font-normal text-muted-foreground">
                  {ROLE_LABELS[user.role]} · {campus.label}
                </p>
              </DropdownMenuLabel>
              {user.roles.length > 1 && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
                    Work as
                  </DropdownMenuLabel>
                  {user.roles
                    .filter((r) => r !== user.role)
                    .map((r) => (
                      <DropdownMenuItem key={r} onClick={() => switchRole(r)}>
                        <Repeat className="size-4" />
                        {ROLE_LABELS[r]}
                      </DropdownMenuItem>
                    ))}
                </>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => signOut({ callbackUrl: "/login" })}>
                <LogOut className="size-4" />
                Log out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </header>

        <main className="mx-auto w-full max-w-7xl p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
