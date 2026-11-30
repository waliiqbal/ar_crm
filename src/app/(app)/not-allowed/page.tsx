import Link from "next/link";
import { Ban } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState, Panel } from "@/components/app/ui";
import { getCtx } from "@/lib/context";
import { homeFor } from "@/lib/roles";

export const metadata = { title: "Not allowed" };

export default async function NotAllowedPage() {
  const ctx = await getCtx();
  return (
    <Panel>
      <EmptyState
        icon={Ban}
        title="Not allowed"
        description="Your role does not have access to this page. If you think this is a mistake, please ask the Super Admin."
        action={
          <Button asChild>
            <Link href={ctx ? homeFor(ctx.role) : "/login"}>Go to my home page</Link>
          </Button>
        }
      />
    </Panel>
  );
}
