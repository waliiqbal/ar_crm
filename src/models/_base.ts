import { Schema, type Model, model, models } from "mongoose";

/**
 * Fields every campus-owned record has: campusId (indexed), createdBy and
 * createdAt/updatedAt (via `timestamps`).
 */
export const campusFields = {
  campusId: { type: Schema.Types.ObjectId, ref: "Campus", required: true, index: true },
  createdBy: { type: Schema.Types.ObjectId, ref: "User" },
};

/** Fields for records that lock once saved ("No edit after submit"). */
export const lockFields = {
  locked: { type: Boolean, default: true },
  editAllowedUntil: { type: Date, default: null },
  cancelled: { type: Boolean, default: false },
  cancelReason: { type: String, default: "" },
};

export const schemaOptions = { timestamps: true, strict: true as const };

/** Avoid "Cannot overwrite model" during hot reload. */
export function defineModel<T>(name: string, schema: Schema<T>, collection?: string): Model<T> {
  return (models[name] as Model<T>) || model<T>(name, schema, collection);
}
