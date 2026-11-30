import { api } from "@/lib/guard";
import { audit } from "@/lib/audit";
import { campusInput } from "@/lib/validators";
import { Campus } from "@/models/Campus";

export const GET = api({ roles: ["super_admin"] }, async () => {
  const campuses = await Campus.find().sort({ createdAt: 1 }).lean();
  return { campuses };
});

export const POST = api({ roles: ["super_admin"] }, async (req, ctx) => {
  const data = campusInput.parse(await req.json());
  const campus = await Campus.create({ ...data, createdBy: ctx.userId });
  await audit(ctx, {
    action: "create",
    collection: "campuses",
    refId: campus._id,
    campusId: String(campus._id),
    summary: `Added campus ${campus.name} (${campus.code})`,
    after: campus.toObject(),
  });
  return { campus: { _id: String(campus._id), name: campus.name } };
});
