import { ComingSoon } from "@/components/app/coming-soon";
import { requirePage } from "@/lib/guard";

export const metadata = { title: "New Registration" };

export default async function Page() {
  await requirePage("registration");
  return <ComingSoon title="New Registration" description="Register a new student with fee plan and discount." />;
}
