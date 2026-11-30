import { ComingSoon } from "@/components/app/coming-soon";
import { requirePage } from "@/lib/guard";

export const metadata = { title: "My Attendance" };

export default async function Page() {
  await requirePage("myAttendance");
  return <ComingSoon title="My Attendance" description="Your daily attendance for each month." />;
}
