import { ComingSoon } from "@/components/app/coming-soon";
import { requirePage } from "@/lib/guard";

export const metadata = { title: "Cash & Bank Book" };

export default async function Page() {
  await requirePage("books");
  return <ComingSoon title="Cash & Bank Book" description="Daily cash book and bank book for your campus." />;
}
