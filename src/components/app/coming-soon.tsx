import { Hammer } from "lucide-react";
import { EmptyState, PageHeader, Panel } from "@/components/app/ui";

/** Temporary page for modules built in later steps. */
export function ComingSoon({ title, description }: { title: string; description: string }) {
  return (
    <div className="space-y-6">
      <PageHeader title={title} description={description} />
      <Panel>
        <EmptyState
          icon={Hammer}
          title="This page is being built"
          description="It will be ready in an upcoming update. You can use the other pages in the menu meanwhile."
        />
      </Panel>
    </div>
  );
}
