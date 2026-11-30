import { ComingSoon } from "@/components/app/coming-soon";
import { requirePage } from "@/lib/guard";

export const metadata = { title: "Marks & Reports" };

export default async function Page() {
  await requirePage("marks");
  return <ComingSoon title="Marks & Reports" description="Enter test marks and write monthly progress reports." />;
}
