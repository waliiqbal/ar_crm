import { ComingSoon } from "@/components/app/coming-soon";
import { requirePage } from "@/lib/guard";

export const metadata = { title: "Expenses" };

export default async function Page() {
  await requirePage("expenses");
  return <ComingSoon title="Expenses" description="Record campus expenses with receipt photos." />;
}
