import { ComingSoon } from "@/components/app/coming-soon";
import { requirePage } from "@/lib/guard";

export const metadata = { title: "Tasks" };

export default async function Page() {
  await requirePage("tasks");
  return <ComingSoon title="Tasks" description="Send and track tasks for your team." />;
}
