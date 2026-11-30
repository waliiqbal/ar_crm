import { ComingSoon } from "@/components/app/coming-soon";
import { requirePage } from "@/lib/guard";

export const metadata = { title: "Students" };

export default async function Page() {
  await requirePage("students");
  return <ComingSoon title="Students" description="All students, their attendance, fees and results." />;
}
