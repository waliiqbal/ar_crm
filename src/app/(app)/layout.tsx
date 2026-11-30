import { redirect } from "next/navigation";
import { AppShell } from "@/components/app/shell";
import { getCtx } from "@/lib/context";
import { getSettings } from "@/lib/settings";
import { navFor } from "@/lib/roles";
import { Campus } from "@/models/Campus";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getCtx();
  if (!ctx) redirect("/login");

  const settings = await getSettings();
  const options = ctx.isSuperAdmin
    ? (await Campus.find({ active: true }).sort({ createdAt: 1 }).select("name").lean()).map((c) => ({
        id: String(c._id),
        name: c.name,
      }))
    : [];

  return (
    <AppShell
      nav={navFor(ctx.role)}
      user={{ name: ctx.name, role: ctx.role, roles: ctx.roles }}
      instituteName={settings.instituteName}
      logoUrl={settings.logoUrl || undefined}
      campus={{
        canSwitch: ctx.isSuperAdmin,
        current: ctx.scopeCampusId,
        label: ctx.scopeCampusName,
        options,
      }}
    >
      {children}
    </AppShell>
  );
}
