import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { connectDB } from "@/lib/db";
import { isRole, type Role } from "@/lib/roles";
import { User } from "@/models/User";
import { Student } from "@/models/Student";
import { AuditLog } from "@/models/AuditLog";

declare module "next-auth" {
  interface Session {
    user: { id: string; name: string; email: string; activeRole: Role; campusView: string | null };
  }
  interface User {
    id: string;
    roles?: Role[];
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    uid?: string;
    activeRole?: Role;
    /** Super Admin only: a campus id, or null for "All campuses". */
    campusView?: string | null;
  }
}

/** Default role on login — the most senior role the person holds. */
const ROLE_PRIORITY: Role[] = [
  "super_admin",
  "campus_manager",
  "accountant",
  "admin",
  "instructor",
  "student",
];

export const authOptions: NextAuthOptions = {
  session: { strategy: "jwt", maxAge: 60 * 60 * 12 },
  pages: { signIn: "/login" },
  providers: [
    CredentialsProvider({
      name: "Email and password",
      credentials: {
        username: { label: "Email or roll number", type: "text" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        // Forgive stray spaces and quote marks copied along with the login.
        const username = credentials?.username?.trim().replace(/^[`'"]+|[`'"]+$/g, "").trim().toLowerCase();
        const password = (credentials?.password ?? "").trim();
        const fail = (reason: string) => {
          if (process.env.NODE_ENV !== "production") console.warn(`[login] "${username}" failed: ${reason}`);
          return null;
        };
        if (!username || !password) return fail("empty email or password");

        await connectDB();
        let user = await User.findOne({ email: username }).select("+passwordHash");
        if (!user) {
          // Students may log in with their roll number.
          const student = await Student.findOne({ rollNo: username.toUpperCase() })
            .select("_id")
            .lean();
          if (student) user = await User.findOne({ studentId: student._id }).select("+passwordHash");
        }
        if (!user) return fail("no user with this email or roll number");
        if (!user.active) return fail("account is switched off");
        if (!(await bcrypt.compare(password, user.passwordHash))) return fail("wrong password");

        const roles = user.roles as Role[];
        const role = ROLE_PRIORITY.find((r) => roles.includes(r)) ?? roles[0];
        user.lastLoginAt = new Date();
        await user.save();
        await AuditLog.create({
          userId: user._id,
          userName: user.name,
          role,
          campusId: user.campusId,
          action: "login",
          collectionName: "users",
          refId: user._id,
          summary: `${user.name} logged in`,
        });

        return { id: String(user._id), name: user.name, email: user.email, roles };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user, trigger, session }) {
      if (user) {
        token.uid = user.id;
        const roles = user.roles ?? [];
        token.activeRole = ROLE_PRIORITY.find((r) => roles.includes(r)) ?? roles[0];
        token.campusView = null;
      }
      // Role / campus switching from the top bar. Values are re-checked
      // against the database on every request in getCtx().
      if (trigger === "update" && session && typeof session === "object") {
        const s = session as { activeRole?: unknown; campusView?: unknown };
        if (isRole(s.activeRole)) token.activeRole = s.activeRole;
        if (s.campusView === null || typeof s.campusView === "string") {
          token.campusView = s.campusView || null;
        }
      }
      return token;
    },
    async session({ session, token }) {
      session.user = {
        id: token.uid ?? "",
        name: token.name ?? "",
        email: token.email ?? "",
        activeRole: token.activeRole ?? "student",
        campusView: token.campusView ?? null,
      };
      return session;
    },
  },
};
