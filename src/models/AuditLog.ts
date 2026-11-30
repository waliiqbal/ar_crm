import { Schema } from "mongoose";
import { ROLES } from "@/lib/roles";
import { defineModel } from "./_base";

/** Insert-only. Every update/delete path is blocked at the model level. */
const AuditLogSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", index: true },
    userName: { type: String, default: "" },
    role: { type: String, enum: [...ROLES, "system"], required: true },
    campusId: { type: Schema.Types.ObjectId, ref: "Campus", default: null, index: true },
    action: { type: String, required: true }, // login, create, update, approve, reject, payment, cancel…
    collectionName: { type: String, default: "" },
    refId: { type: Schema.Types.ObjectId, default: null },
    summary: { type: String, default: "" },
    before: { type: Schema.Types.Mixed, default: null },
    after: { type: Schema.Types.Mixed, default: null },
    at: { type: Date, default: Date.now, index: true },
  },
  { strict: true, versionKey: false },
);

const blocked = function () {
  throw new Error("Audit log is insert-only");
};
for (const op of [
  "updateOne",
  "updateMany",
  "findOneAndUpdate",
  "replaceOne",
  "findOneAndReplace",
  "deleteOne",
  "deleteMany",
  "findOneAndDelete",
] as const) {
  AuditLogSchema.pre(op, blocked);
}

export const AuditLog = defineModel("AuditLog", AuditLogSchema, "auditLogs");
