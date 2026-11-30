import { Schema, type InferSchemaType, type HydratedDocument } from "mongoose";
import { ROLES } from "@/lib/roles";
import { defineModel, schemaOptions } from "./_base";

const UserSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: { type: String, default: "", trim: true },
    passwordHash: { type: String, required: true, select: false },
    roles: {
      type: [{ type: String, enum: ROLES }],
      required: true,
      validate: { validator: (v: string[]) => v.length > 0, message: "Pick at least one role" },
    },
    /** Empty for Super Admin (sees all campuses). */
    campusId: { type: Schema.Types.ObjectId, ref: "Campus", default: null, index: true },
    /** Set for student logins. */
    studentId: { type: Schema.Types.ObjectId, ref: "Student", default: null },
    active: { type: Boolean, default: true },
    lastLoginAt: { type: Date, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  schemaOptions,
);

export type UserDoc = HydratedDocument<InferSchemaType<typeof UserSchema>>;
export const User = defineModel("User", UserSchema, "users");
