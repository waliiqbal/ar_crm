import { ComingSoon } from "@/components/app/coming-soon";
import { requirePage } from "@/lib/guard";

export const metadata = { title: "My Fees" };

export default async function Page() {
  await requirePage("myFees");
  return <ComingSoon title="My Fees" description="Your fee history and receipts." />;
}
