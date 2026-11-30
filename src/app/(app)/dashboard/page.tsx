import { Building2, GraduationCap, Users, BookOpen } from "lucide-react";
import { PageHeader, Panel, StatCard, StatGrid } from "@/components/app/ui";
import { campusFilter } from "@/lib/context";
import { requirePage } from "@/lib/guard";
import { ROLE_LABELS } from "@/lib/roles";
import { Campus } from "@/models/Campus";
import { Course } from "@/models/Course";
import { Student } from "@/models/Student";
import { User } from "@/models/User";

export const metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const ctx = await requirePage("dashboard");
  const scope = campusFilter(ctx);

  const [students, staff, campuses, courses] = await Promise.all([
    Student.countDocuments({ ...scope, status: "active" }),
    User.countDocuments({ ...scope, active: true, roles: { $nin: ["student", "super_admin"] } }),
    Campus.countDocuments({ active: true }),
    Course.countDocuments({ active: true }),
  ]);

  const firstName = ctx.name.split(" ")[0];

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome, ${firstName}`}
        description={`${ROLE_LABELS[ctx.role]} · ${ctx.scopeCampusName}`}
      />
      <StatGrid>
        <StatCard label="Active students" value={students.toLocaleString("en-PK")} icon={GraduationCap} />
        <StatCard label="Staff" value={staff} icon={Users} tone="slate" />
        <StatCard label="Courses" value={courses} icon={BookOpen} tone="green" />
        <StatCard
          label={ctx.isSuperAdmin ? "Campuses" : "Your campus"}
          value={ctx.isSuperAdmin ? campuses : (ctx.campusName ?? "—")}
          icon={Building2}
          tone="amber"
        />
      </StatGrid>
      <Panel className="p-6">
        <p className="text-base text-muted-foreground">
          Fee collection, attendance, follow-ups and approvals will appear here as each module is switched on.
        </p>
      </Panel>
    </div>
  );
}
