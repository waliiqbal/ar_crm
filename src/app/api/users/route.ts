import bcrypt from "bcryptjs";
import { api, AppError } from "@/lib/guard";
import { audit } from "@/lib/audit";
import { userCreateInput } from "@/lib/validators";
import { Campus } from "@/models/Campus";
import { User } from "@/models/User";

export const POST = api({ roles: ["super_admin"] }, async (req, ctx) => {
  const { password, ...data } = userCreateInput.parse(await req.json());
  const campusId = data.roles.every((r) => r === "super_admin") ? null : data.campusId;
  if (campusId && !(await Campus.exists({ _id: campusId }))) throw new AppError("Please pick a valid campus");

  const user = await User.create({
    ...data,
    campusId,
    passwordHash: await bcrypt.hash(password, 10),
    createdBy: ctx.userId,
  });
  await audit(ctx, {
    action: "create",
    collection: "users",
    refId: user._id,
    campusId: campusId,
    summary: `Added user ${user.name} (${user.roles.join(", ")})`,
    after: user.toObject(),
  });
  return { user: { _id: String(user._id) } };
});
