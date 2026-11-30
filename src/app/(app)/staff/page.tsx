import { ComingSoon } from "@/components/app/coming-soon";
import { requirePage } from "@/lib/guard";

export const metadata = { title: "Staff & Salary" };

export default async function Page() {
  await requirePage("staff");
  return <ComingSoon title="Staff & Salary" description="Staff hours from the attendance machine and monthly salary." />;
}
