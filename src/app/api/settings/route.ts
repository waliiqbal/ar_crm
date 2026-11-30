import { api } from "@/lib/guard";
import { audit } from "@/lib/audit";
import { getSettings } from "@/lib/settings";
import { settingsInput } from "@/lib/validators";
import { Settings } from "@/models/Settings";

export const GET = api({ roles: "any" }, async () => {
  const s = await getSettings();
  return { settings: s };
});

export const PUT = api({ roles: ["super_admin"] }, async (req, ctx) => {
  const data = settingsInput.parse(await req.json());
  const before = await getSettings();
  const after = await Settings.findOneAndUpdate(
    { key: "global" },
    { ...data, updatedBy: ctx.userId },
    { returnDocument: "after" },
  ).lean();

  // Keep the logo out of the log — it is a large image string.
  const strip = (s: object | null) => (s ? { ...s, logoUrl: (s as { logoUrl?: string }).logoUrl ? "[image]" : "" } : s);
  await audit(ctx, {
    action: "update",
    collection: "settings",
    refId: before._id,
    campusId: null,
    summary: "Changed rules in Settings",
    before: strip(before),
    after: strip(after),
  });
  return { ok: true };
});
