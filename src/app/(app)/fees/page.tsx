import { ComingSoon } from "@/components/app/coming-soon";
import { requirePage } from "@/lib/guard";

export const metadata = { title: "Fees" };

export default async function Page() {
  await requirePage("fees");
  return <ComingSoon title="Fees" description="Take fees, verify bank transfers and print receipts." />;
}
