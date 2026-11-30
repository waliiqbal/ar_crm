import { Schema, type InferSchemaType } from "mongoose";
import { defineModel, schemaOptions } from "./_base";

/** One document (key: "global") holding the rules Super Admin can change. */
const SettingsSchema = new Schema(
  {
    key: { type: String, default: "global", unique: true },
    instituteName: { type: String, default: "AR Aerospace", trim: true },
    logoUrl: { type: String, default: "" },
    discountLimitPct: { type: Number, default: 8, min: 0, max: 100 },
    feeDueDay: { type: Number, default: 10, min: 1, max: 28 },
    graceMinutes: { type: Number, default: 15, min: 0, max: 180 },
    /** Class start time for students (HH:mm, Pakistan time). */
    classStartTime: { type: String, default: "09:00" },
    /** After this time with no punch, a student is absent. */
    absentCutoffTime: { type: String, default: "11:00" },
    /** Staff duty start time (HH:mm). */
    staffStartTime: { type: String, default: "09:00" },
    halfDayLateHours: { type: Number, default: 3, min: 0 },
    absentLateHours: { type: Number, default: 3, min: 0 },
    requiredHours: { type: Number, default: 180, min: 1 },
    /** Paisa. Expenses above this need Super Admin approval. */
    expenseApprovalLimit: { type: Number, default: 50_000_00, min: 0 },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  schemaOptions,
);

export type SettingsData = InferSchemaType<typeof SettingsSchema>;
export const Settings = defineModel("Settings", SettingsSchema, "settings");
