import { ComingSoon } from "@/components/app/coming-soon";
import { requirePage } from "@/lib/guard";

export const metadata = { title: "Reports" };

export default async function Page() {
  await requirePage("reports");
  return <ComingSoon title="Reports" description="Monthly summaries across campuses." />;
}
