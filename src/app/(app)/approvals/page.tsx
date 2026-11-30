import { ComingSoon } from "@/components/app/coming-soon";
import { requirePage } from "@/lib/guard";

export const metadata = { title: "Approvals" };

export default async function Page() {
  await requirePage("approvals");
  return <ComingSoon title="Approvals" description="Discounts, edit requests and large expenses waiting for you." />;
}
