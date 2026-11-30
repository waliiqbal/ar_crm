import { Schema } from "mongoose";
import { campusFields, defineModel, schemaOptions } from "./_base";

/** Payroll details for a staff user. Salary in paisa. */
const StaffSchema = new Schema(
  {
    ...campusFields,
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    designation: { type: String, default: "", trim: true },
    monthlySalary: { type: Number, required: true, min: 0 },
    requiredHours: { type: Number, default: 180, min: 1 },
    cardNo: { type: String, default: "", trim: true },
    active: { type: Boolean, default: true },
  },
  schemaOptions,
);

StaffSchema.index({ campusId: 1, cardNo: 1 });

export const Staff = defineModel("Staff", StaffSchema, "staff");
