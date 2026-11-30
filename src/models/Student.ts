import { Schema } from "mongoose";
import { campusFields, defineModel, lockFields, schemaOptions } from "./_base";

const StudentSchema = new Schema(
  {
    ...campusFields,
    ...lockFields,
    rollNo: { type: String, required: true, unique: true, uppercase: true },
    name: { type: String, required: true, trim: true },
    guardianName: { type: String, required: true, trim: true },
    cnic: { type: String, required: true, trim: true },
    dob: { type: Date, required: true },
    phone: { type: String, required: true, trim: true },
    parentWhatsapp: { type: String, required: true, trim: true },
    address: { type: String, default: "", trim: true },
    qualification: { type: String, default: "", trim: true },
    leadSource: {
      type: String,
      enum: ["walk_in", "phone", "facebook", "data_list", "referral", ""],
      default: "",
    },
    enquiryId: { type: Schema.Types.ObjectId, ref: "Enquiry", default: null },
    photoUrl: { type: String, default: "" },
    courseId: { type: Schema.Types.ObjectId, ref: "Course", required: true, index: true },
    batch: { type: String, required: true, trim: true },
    cardNo: { type: String, default: "", trim: true, index: true },
    feePlan: { type: String, enum: ["monthly", "yearly"], default: "monthly" },
    discountPct: { type: Number, default: 0, min: 0, max: 100 },
    discountReason: { type: String, default: "" },
    /** none = no discount, applied = within limit or approved, pending = waiting for Super Admin. */
    discountStatus: {
      type: String,
      enum: ["none", "applied", "pending", "rejected"],
      default: "none",
    },
    requestedDiscountPct: { type: Number, default: 0 },
    status: { type: String, enum: ["active", "left", "completed"], default: "active", index: true },
    admissionDate: { type: Date, default: Date.now },
  },
  schemaOptions,
);

StudentSchema.index({ campusId: 1, cardNo: 1 });

export const Student = defineModel("Student", StudentSchema, "students");
