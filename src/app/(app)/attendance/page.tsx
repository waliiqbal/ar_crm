import { ComingSoon } from "@/components/app/coming-soon";
import { requirePage } from "@/lib/guard";

export const metadata = { title: "Attendance" };

export default async function Page() {
  await requirePage("attendance");
  return <ComingSoon title="Attendance" description="Today's check-ins and the monthly attendance sheet." />;
}
