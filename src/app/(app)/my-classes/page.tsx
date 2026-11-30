import { ComingSoon } from "@/components/app/coming-soon";
import { requirePage } from "@/lib/guard";

export const metadata = { title: "My Classes" };

export default async function Page() {
  await requirePage("myClasses");
  return <ComingSoon title="My Classes" description="Class attendance for your batches." />;
}
