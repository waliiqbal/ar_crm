"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Award,
  BadgeCheck,
  BookOpen,
  CalendarCheck,
  ClipboardList,
  FileBarChart,
  GraduationCap,
  History,
  LayoutDashboard,
  ListTodo,
  NotebookPen,
  PhoneCall,
  Plane,
  Receipt,
  Settings,
  UserPlus,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

const ICONS: Record<string, LucideIcon> = {
  Award,
  BadgeCheck,
  BookOpen,
  CalendarCheck,
  ClipboardList,
  FileBarChart,
  GraduationCap,
  History,
  LayoutDashboard,
  ListTodo,
  NotebookPen,
  PhoneCall,
  Receipt,
  Settings,
  UserPlus,
  Users,
  Wallet,
};

export type NavLink = { key: string; href: string; label: string; icon: string };

export function Brand({ name, logoUrl }: { name: string; logoUrl?: string }) {
  return (
    <div className="flex items-center gap-3 px-2">
      {logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={logoUrl} alt="" className="size-10 rounded-xl object-contain" />
      ) : (
        <div className="flex size-10 items-center justify-center rounded-xl bg-primary text-primary-foreground">
          <Plane className="size-5" />
        </div>
      )}
      <div className="min-w-0 leading-tight">
        <p className="truncate text-base font-semibold text-foreground">AR CRM</p>
        <p className="truncate text-xs text-muted-foreground">{name}</p>
      </div>
    </div>
  );
}

export function SidebarNav({ items, onNavigate }: { items: NavLink[]; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav className="flex flex-col gap-1" aria-label="Main menu">
      {items.map((item) => {
        const Icon = ICONS[item.icon] ?? LayoutDashboard;
        const active = pathname === item.href || pathname.startsWith(item.href + "/");
        return (
          <Link
            key={item.key}
            href={item.href}
            onClick={onNavigate}
            className={cn(
              "flex h-11 items-center gap-3 rounded-xl px-3 text-[15px] font-medium transition-colors",
              active
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
            )}
          >
            <Icon className="size-5 shrink-0" />
            <span className="truncate">{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
