import { ComingSoon } from "@/components/app/coming-soon";
import { requirePage } from "@/lib/guard";

export const metadata = { title: "Daily Report" };

export default async function Page() {
  await requirePage("dailyReport");
  return <ComingSoon title="Daily Report" description="Fill your short report before leaving for the day." />;
}
