import mongoose from 'mongoose';

// A course runs as campus batches: every student of one campus batch starts in the same month.
const batchSchema = new mongoose.Schema(
  {
    startMonth: { type: String, required: true, match: /^\d{4}-(0[1-9]|1[0-2])$/ }, // YYYY-MM
  },
  { _id: true }
);

const campusRunSchema = new mongoose.Schema(
  {
    campus: { type: String, required: true },
    batches: { type: [batchSchema], default: [] },
  },
  { _id: false }
);

const courseSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    shortName: { type: String, trim: true, default: '' },
    monthlyFeePaisa: { type: Number, required: true, min: 0 },
    registrationFeePaisa: { type: Number, default: 0, min: 0 },
    durationMonths: { type: Number, required: true, min: 1, max: 60 },
    classStart: { type: String, default: '09:00' }, // HH:mm
    classEnd: { type: String, default: '13:00' },
    days: { type: String, default: 'Mon–Sat' },
    campuses: { type: [campusRunSchema], default: [] },
    isActive: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

courseSchema.methods.toPublic = function toPublic() {
  return {
    id: this._id.toString(),
    name: this.name,
    shortName: this.shortName,
    monthlyFee: Math.round(this.monthlyFeePaisa / 100),
    registrationFee: Math.round(this.registrationFeePaisa / 100),
    durationMonths: this.durationMonths,
    classStart: this.classStart,
    classEnd: this.classEnd,
    days: this.days,
    campuses: this.campuses.map((c) => ({
      campus: c.campus,
      batches: c.batches.map((b) => ({ id: b._id.toString(), startMonth: b.startMonth })).sort((a, b) => a.startMonth.localeCompare(b.startMonth)),
    })),
    isActive: this.isActive,
    createdAt: this.createdAt,
  };
};

export const Course = mongoose.model('Course', courseSchema);
