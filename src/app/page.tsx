import { redirect } from "next/navigation";
import { getCtx } from "@/lib/context";
import { homeFor } from "@/lib/roles";

/** Sends each person to the first item of their sidebar. */
export default async function Home() {
  const ctx = await getCtx();
  redirect(ctx ? homeFor(ctx.role) : "/login");
}
