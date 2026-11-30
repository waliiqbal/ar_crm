import { isValidObjectId } from "mongoose";
import { api, AppError } from "@/lib/guard";
import { audit } from "@/lib/audit";
import { campusInput } from "@/lib/validators";
import { Campus } from "@/models/Campus";

export const PATCH = api({ roles: ["super_admin"] }, async (req, ctx, route) => {
  const { id } = await route.params;
  if (!isValidObjectId(id)) throw new AppError("Campus not found", 404);
  const data = campusInput.parse(await req.json());

  const campus = await Campus.findById(id);
  if (!campus) throw new AppError("Campus not found", 404);
  const before = campus.toObject();
  campus.set(data);
  await campus.save();

  await audit(ctx, {
    action: "update",
    collection: "campuses",
    refId: campus._id,
    campusId: String(campus._id),
    summary: `Updated campus ${campus.name}`,
    before,
    after: campus.toObject(),
  });
  return { ok: true };
});
