import { Schema, type InferSchemaType, type HydratedDocument } from "mongoose";
import { randomBytes } from "crypto";
import { defineModel, schemaOptions } from "./_base";

const CampusSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    city: { type: String, required: true, trim: true },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true, maxlength: 5 },
    note: { type: String, default: "", trim: true },
    active: { type: Boolean, default: true },
    /** Secret the attendance machine / sync app sends to POST /api/attendance/punch. */
    apiKey: { type: String, select: false, default: () => randomBytes(24).toString("hex") },
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  schemaOptions,
);

export type CampusDoc = HydratedDocument<InferSchemaType<typeof CampusSchema>>;
export const Campus = defineModel("Campus", CampusSchema, "campuses");
