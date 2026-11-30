import { isValidObjectId } from "mongoose";
import { api, AppError } from "@/lib/guard";
import { audit } from "@/lib/audit";
import { userUpdateInput } from "@/lib/validators";
import { Campus } from "@/models/Campus";
import { User } from "@/models/User";

export const PATCH = api({ roles: ["super_admin"] }, async (req, ctx, route) => {
  const { id } = await route.params;
  if (!isValidObjectId(id)) throw new AppError("User not found", 404);
  const data = userUpdateInput.parse(await req.json());

  const user = await User.findById(id);
  if (!user) throw new AppError("User not found", 404);
  if (user.roles.includes("student")) throw new AppError("Student logins are managed from the student's profile");

  if (id === ctx.userId) {
    if (!data.active) throw new AppError("You cannot switch off your own account");
    if (!data.roles.includes("super_admin")) throw new AppError("You cannot remove your own Super Admin role");
  }

  const campusId = data.roles.every((r) => r === "super_admin") ? null : data.campusId;
  if (campusId && !(await Campus.exists({ _id: campusId }))) throw new AppError("Please pick a valid campus");

  const before = user.toObject();
  user.set({ ...data, campusId });
  await user.save();

  await audit(ctx, {
    action: data.active === before.active ? "update" : data.active ? "activate" : "deactivate",
    collection: "users",
    refId: user._id,
    campusId,
    summary: `Updated user ${user.name}`,
    before,
    after: user.toObject(),
  });
  return { ok: true };
});
