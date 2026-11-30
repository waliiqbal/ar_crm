"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, Percent, Plus, ShieldCheck, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader, StatCard, StatGrid } from "@/components/app/ui";
import { CampusesTab } from "./campuses-tab";
import { UsersTab } from "./users-tab";
import { RulesTab } from "./rules-tab";
import type { CampusRow, RulesData, UserRow } from "./types";

type Tab = "campuses" | "users" | "rules";

export function SettingsView({
  initialTab,
  campuses,
  users,
  settings,
}: {
  initialTab: Tab;
  campuses: CampusRow[];
  users: UserRow[];
  settings: RulesData;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>(initialTab);
  const [addOpen, setAddOpen] = useState<null | "campus" | "user">(null);

  function changeTab(t: string) {
    setTab(t as Tab);
    router.replace(`/settings?tab=${t}`, { scroll: false });
  }

  const action =
    tab === "campuses" ? (
      <Button size="lg" onClick={() => setAddOpen("campus")}>
        <Plus className="size-5" /> Add Campus
      </Button>
    ) : tab === "users" ? (
      <Button size="lg" onClick={() => setAddOpen("user")}>
        <Plus className="size-5" /> Add User
      </Button>
    ) : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        description="Campuses, user logins and the rules the whole institute follows."
        action={action}
      />

      <StatGrid>
        <StatCard label="Campuses" value={campuses.filter((c) => c.active).length} icon={Building2} />
        <StatCard label="Active users" value={users.filter((u) => u.active).length} icon={Users} tone="green" />
        <StatCard
          label="Super Admins"
          value={users.filter((u) => u.active && u.roles.includes("super_admin")).length}
          icon={ShieldCheck}
          tone="slate"
        />
        <StatCard label="Staff discount limit" value={`${settings.discountLimitPct}%`} icon={Percent} tone="amber" />
      </StatGrid>

      <Tabs value={tab} onValueChange={changeTab}>
        <TabsList className="h-12 p-1">
          <TabsTrigger value="campuses" className="h-10 px-5 text-[15px]">Campuses</TabsTrigger>
          <TabsTrigger value="users" className="h-10 px-5 text-[15px]">Users</TabsTrigger>
          <TabsTrigger value="rules" className="h-10 px-5 text-[15px]">Rules</TabsTrigger>
        </TabsList>
        <TabsContent value="campuses" className="mt-4">
          <CampusesTab
            campuses={campuses}
            addOpen={addOpen === "campus"}
            onAddClose={() => setAddOpen(null)}
            onAdd={() => setAddOpen("campus")}
          />
        </TabsContent>
        <TabsContent value="users" className="mt-4">
          <UsersTab
            users={users}
            campuses={campuses}
            addOpen={addOpen === "user"}
            onAddClose={() => setAddOpen(null)}
            onAdd={() => setAddOpen("user")}
          />
        </TabsContent>
        <TabsContent value="rules" className="mt-4">
          <RulesTab settings={settings} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
