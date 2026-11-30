import bcrypt from "bcryptjs";
import { isValidObjectId } from "mongoose";
import { api, AppError } from "@/lib/guard";
import { audit } from "@/lib/audit";
import { passwordInput } from "@/lib/validators";
import { User } from "@/models/User";

export const POST = api({ roles: ["super_admin"] }, async (req, ctx, route) => {
  const { id } = await route.params;
  if (!isValidObjectId(id)) throw new AppError("User not found", 404);
  const { password } = passwordInput.parse(await req.json());

  const user = await User.findByIdAndUpdate(id, { passwordHash: await bcrypt.hash(password, 10) }).lean();
  if (!user) throw new AppError("User not found", 404);

  await audit(ctx, {
    action: "reset-password",
    collection: "users",
    refId: user._id,
    campusId: user.campusId ? String(user.campusId) : null,
    summary: `Reset password for ${user.name}`,
  });
  return { ok: true };
});
