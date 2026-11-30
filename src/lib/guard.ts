import "server-only";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import mongoose from "mongoose";
import { getCtx, type Ctx } from "@/lib/context";
import { canOpenPage, type PageKey, type Role } from "@/lib/roles";

/** Use at the top of every page. Redirects to login or "Not allowed". */
export async function requirePage(page: PageKey): Promise<Ctx> {
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  if (!canOpenPage(ctx.role, page)) redirect("/not-allowed");
  return ctx;
}

/** A user-facing error with a plain-words message and HTTP status. */
export class AppError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

export const notAllowed = () => new AppError("Not allowed", 403);

type RouteContext = { params: Promise<Record<string, string>> };
type Handler = (req: Request, ctx: Ctx, route: RouteContext) => Promise<Response | unknown>;

/**
 * Wraps every API route: checks login, role, and turns errors into
 * friendly JSON. `roles` lists which roles may call this route.
 */
export function api(opts: { roles: Role[] | "any" }, handler: Handler) {
  return async (req: Request, route: RouteContext) => {
    try {
      const ctx = await getCtx();
      if (!ctx) return NextResponse.json({ error: "Please log in again" }, { status: 401 });
      if (opts.roles !== "any" && !opts.roles.includes(ctx.role)) {
        return NextResponse.json({ error: "Not allowed" }, { status: 403 });
      }
      const result = await handler(req, ctx, route);
      return result instanceof Response ? result : NextResponse.json(result ?? { ok: true });
    } catch (err) {
      return errorResponse(err);
    }
  };
}

export function errorResponse(err: unknown) {
  if (err instanceof AppError) {
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  if (err instanceof ZodError) {
    const first = err.issues[0];
    return NextResponse.json(
      { error: first?.message ?? "Please check the form", fields: err.issues.map((i) => i.path.join(".")) },
      { status: 400 },
    );
  }
  if (err instanceof mongoose.Error.ValidationError) {
    const first = Object.values(err.errors)[0];
    return NextResponse.json({ error: first?.message ?? "Please check the form" }, { status: 400 });
  }
  if (typeof err === "object" && err && (err as { code?: number }).code === 11000) {
    const key = Object.keys((err as { keyValue?: object }).keyValue ?? {})[0] ?? "value";
    return NextResponse.json({ error: `This ${key} is already in use` }, { status: 409 });
  }
  console.error(err);
  return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
}
