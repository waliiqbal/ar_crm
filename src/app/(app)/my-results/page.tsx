import { ComingSoon } from "@/components/app/coming-soon";
import { requirePage } from "@/lib/guard";

export const metadata = { title: "My Results" };

export default async function Page() {
  await requirePage("myResults");
  return <ComingSoon title="My Results" description="Your test and module exam results." />;
}
