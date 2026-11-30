import { randomBytes } from "crypto";
import { isValidObjectId } from "mongoose";
import { api, AppError } from "@/lib/guard";
import { audit } from "@/lib/audit";
import { Campus } from "@/models/Campus";

/** Show the attendance machine key for a campus. */
export const GET = api({ roles: ["super_admin"] }, async (_req, _ctx, route) => {
  const { id } = await route.params;
  if (!isValidObjectId(id)) throw new AppError("Campus not found", 404);
  const campus = await Campus.findById(id).select("+apiKey").lean();
  if (!campus) throw new AppError("Campus not found", 404);
  return { apiKey: campus.apiKey };
});

/** Make a new key (the old one stops working at once). */
export const POST = api({ roles: ["super_admin"] }, async (_req, ctx, route) => {
  const { id } = await route.params;
  if (!isValidObjectId(id)) throw new AppError("Campus not found", 404);
  const apiKey = randomBytes(24).toString("hex");
  const campus = await Campus.findByIdAndUpdate(id, { apiKey }, { returnDocument: "after" }).lean();
  if (!campus) throw new AppError("Campus not found", 404);
  await audit(ctx, {
    action: "update",
    collection: "campuses",
    refId: campus._id,
    campusId: String(campus._id),
    summary: `Made a new attendance machine key for ${campus.name}`,
  });
  return { apiKey };
});
