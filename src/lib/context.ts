import "server-only";
import { cache } from "react";
import { getServerSession } from "next-auth";
import { isValidObjectId, Types } from "mongoose";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import type { Role } from "@/lib/roles";
import { User } from "@/models/User";
import { Campus } from "@/models/Campus";

/** Who is making this request, with which role, for which campus. */
export type Ctx = {
  userId: string;
  name: string;
  email: string;
  roles: Role[];
  /** The role this action is saved under. */
  role: Role;
  /** The user's own campus (null for Super Admin). */
  campusId: string | null;
  campusName: string | null;
  /**
   * Campus filter for reads. A campus id, or null meaning "All campuses"
   * (only ever null for Super Admin).
   */
  scopeCampusId: string | null;
  scopeCampusName: string;
  isSuperAdmin: boolean;
  studentId: string | null;
};

/**
 * Loads the logged-in user fresh from the database on every request, so a
 * deactivated user or a changed role takes effect immediately.
 * Cached per request.
 */
export const getCtx = cache(async (): Promise<Ctx | null> => {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return null;

  await connectDB();
  const user = await User.findById(session.user.id)
    .select("name email roles campusId studentId active")
    .lean();
  if (!user || !user.active) return null;

  const roles = user.roles as Role[];
  const role = roles.includes(session.user.activeRole) ? session.user.activeRole : roles[0];
  const isSuperAdmin = role === "super_admin";

  const ownCampus = user.campusId
    ? await Campus.findById(user.campusId).select("name active").lean()
    : null;

  let scopeCampusId: string | null = null;
  let scopeCampusName = "All campuses";

  if (isSuperAdmin) {
    const view = session.user.campusView;
    if (view && isValidObjectId(view)) {
      const c = await Campus.findById(view).select("name").lean();
      if (c) {
        scopeCampusId = String(c._id);
        scopeCampusName = c.name;
      }
    }
  } else {
    // Staff and students are always tied to one active campus.
    if (!ownCampus || !ownCampus.active) return null;
    scopeCampusId = String(ownCampus._id);
    scopeCampusName = ownCampus.name;
  }

  return {
    userId: String(user._id),
    name: user.name,
    email: user.email,
    roles,
    role,
    campusId: user.campusId ? String(user.campusId) : null,
    campusName: ownCampus?.name ?? null,
    scopeCampusId,
    scopeCampusName,
    isSuperAdmin,
    studentId: user.studentId ? String(user.studentId) : null,
  };
});

/** Mongo filter that limits a query to the campuses this person may see. */
export function campusFilter(ctx: Ctx): { campusId?: Types.ObjectId } {
  return ctx.scopeCampusId ? { campusId: new Types.ObjectId(ctx.scopeCampusId) } : {};
}
