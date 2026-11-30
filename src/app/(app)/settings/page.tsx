import { requirePage } from "@/lib/guard";
import { getSettings } from "@/lib/settings";
import { Campus } from "@/models/Campus";
import { User } from "@/models/User";
import { SettingsView } from "./settings-view";
import type { Role } from "@/lib/roles";

export const metadata = { title: "Settings" };

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  await requirePage("settings");
  const { tab } = await searchParams;

  const [settings, campuses, users, staffCounts] = await Promise.all([
    getSettings(),
    Campus.find().sort({ createdAt: 1 }).lean(),
    User.find({ roles: { $ne: "student" } }).sort({ name: 1 }).lean(),
    User.aggregate<{ _id: unknown; n: number }>([
      { $match: { active: true, roles: { $nin: ["student"] }, campusId: { $ne: null } } },
      { $group: { _id: "$campusId", n: { $sum: 1 } } },
    ]),
  ]);

  const staffByCampus = new Map(staffCounts.map((s) => [String(s._id), s.n]));

  return (
    <SettingsView
      initialTab={tab === "users" || tab === "rules" ? tab : "campuses"}
      campuses={campuses.map((c) => ({
        id: String(c._id),
        name: c.name,
        city: c.city,
        code: c.code,
        note: c.note ?? "",
        active: c.active,
        staff: staffByCampus.get(String(c._id)) ?? 0,
      }))}
      users={users.map((u) => ({
        id: String(u._id),
        name: u.name,
        email: u.email,
        phone: u.phone ?? "",
        roles: u.roles as Role[],
        campusId: u.campusId ? String(u.campusId) : null,
        active: u.active,
        lastLoginAt: u.lastLoginAt ? u.lastLoginAt.toISOString() : null,
      }))}
      settings={{
        instituteName: settings.instituteName,
        logoUrl: settings.logoUrl ?? "",
        discountLimitPct: settings.discountLimitPct,
        feeDueDay: settings.feeDueDay,
        graceMinutes: settings.graceMinutes,
        classStartTime: settings.classStartTime,
        absentCutoffTime: settings.absentCutoffTime,
        staffStartTime: settings.staffStartTime,
        halfDayLateHours: settings.halfDayLateHours,
        absentLateHours: settings.absentLateHours,
        requiredHours: settings.requiredHours,
        expenseApprovalLimit: settings.expenseApprovalLimit,
      }}
    />
  );
}
