import { ComingSoon } from "@/components/app/coming-soon";
import { requirePage } from "@/lib/guard";

export const metadata = { title: "Audit Log" };

export default async function Page() {
  await requirePage("audit");
  return <ComingSoon title="Audit Log" description="Every login, change and payment, with who did it." />;
}
