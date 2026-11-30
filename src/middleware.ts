import { withAuth } from "next-auth/middleware";

/**
 * Every page needs a login except /login. API routes are not covered here:
 * each one checks login, role and campus itself (see api() in lib/guard.ts)
 * and answers with JSON instead of a redirect.
 */
export default withAuth({ pages: { signIn: "/login" } });

export const config = {
  matcher: ["/((?!login|api/|_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|webp|ico)$).*)"],
};
