import { Schema } from "mongoose";
import { defineModel, schemaOptions } from "./_base";

/** Courses are shared by all campuses. Fees are stored in paisa. */
const CourseSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, unique: true },
    durationMonths: { type: Number, required: true, min: 1 },
    admissionFee: { type: Number, required: true, min: 0 },
    monthlyFee: { type: Number, required: true, min: 0 },
    yearlyFee: { type: Number, default: null, min: 0 },
    active: { type: Boolean, default: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  schemaOptions,
);

export const Course = defineModel("Course", CourseSchema, "courses");
