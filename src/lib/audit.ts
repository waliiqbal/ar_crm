import "server-only";
import type { ClientSession } from "mongoose";
import type { Ctx } from "@/lib/context";
import { AuditLog } from "@/models/AuditLog";

type AuditInput = {
  action: string;
  collection: string;
  refId?: unknown;
  summary?: string;
  before?: unknown;
  after?: unknown;
  campusId?: string | null;
};

const HIDDEN = new Set(["passwordHash", "apiKey", "__v"]);

/** Strips secrets and converts a document to plain JSON for the log. */
function clean(value: unknown): unknown {
  if (value == null) return null;
  const plain = JSON.parse(JSON.stringify(value));
  if (plain && typeof plain === "object" && !Array.isArray(plain)) {
    for (const k of Object.keys(plain)) if (HIDDEN.has(k)) delete plain[k];
  }
  return plain;
}

/** Records who did what. Insert-only — never edited or deleted. */
export async function audit(ctx: Ctx, input: AuditInput, session?: ClientSession) {
  await AuditLog.create(
    [
      {
        userId: ctx.userId,
        userName: ctx.name,
        role: ctx.role,
        campusId: input.campusId !== undefined ? input.campusId : ctx.campusId,
        action: input.action,
        collectionName: input.collection,
        refId: input.refId ?? null,
        summary: input.summary ?? "",
        before: clean(input.before),
        after: clean(input.after),
        at: new Date(),
      },
    ],
    { session },
  );
}
