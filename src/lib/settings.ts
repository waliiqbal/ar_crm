import "server-only";
import { connectDB } from "@/lib/db";
import { Settings } from "@/models/Settings";

/** Returns the global settings, creating the defaults the first time. */
export async function getSettings() {
  await connectDB();
  const doc = await Settings.findOneAndUpdate(
    { key: "global" },
    { $setOnInsert: { key: "global" } },
    { upsert: true, returnDocument: "after" },
  ).lean();
  return doc!;
}
