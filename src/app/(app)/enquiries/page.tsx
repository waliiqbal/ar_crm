import { ComingSoon } from "@/components/app/coming-soon";
import { requirePage } from "@/lib/guard";

export const metadata = { title: "Enquiries" };

export default async function Page() {
  await requirePage("enquiries");
  return <ComingSoon title="Enquiries" description="Log calls, track follow-ups and turn enquiries into admissions." />;
}
