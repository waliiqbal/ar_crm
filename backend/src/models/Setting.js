import mongoose from 'mongoose';

// One document (key "rules") holds the rules Super Admin sets in Settings.
const settingSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: 'rules' },
    officeStart: { type: String, default: '09:00' }, // HH:mm
    officeEnd: { type: String, default: '17:00' },
    graceMinutes: { type: Number, default: 15, min: 0, max: 120 },
    // Students: late if the first scan is more than this many minutes after the class starts.
    studentGraceMinutes: { type: Number, default: 15, min: 0, max: 120 },
    // Public holidays: Off for staff and students (no short hours, no absence).
    holidays: { type: [{ date: { type: String, required: true }, name: { type: String, default: '' }, _id: false }], default: [] },
    paidLeavesPerMonth: { type: Number, default: 1, min: 0, max: 10 },
    // 0 = Sunday ... 6 = Saturday
    workingDays: { type: [Number], default: [1, 2, 3, 4, 5, 6] },
    maxDiscountPercent: { type: Number, default: 8, min: 0, max: 100 },
    feeDueDay: { type: Number, default: 10, min: 1, max: 28 },
    admissionFeePaisa: { type: Number, default: 1500000, min: 0 },
    // Days the student has to pay the admission fee voucher.
    admissionDueDays: { type: Number, default: 7, min: 1, max: 60 },
    // Bank account printed on every fee voucher.
    bankName: { type: String, default: '' },
    bankAccountTitle: { type: String, default: '' },
    bankAccountNo: { type: String, default: '' },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

settingSchema.methods.toPublic = function toPublic() {
  return {
    officeStart: this.officeStart,
    officeEnd: this.officeEnd,
    graceMinutes: this.graceMinutes,
    studentGraceMinutes: this.studentGraceMinutes,
    holidays: [...(this.holidays || [])].map((h) => ({ date: h.date, name: h.name })).sort((a, b) => a.date.localeCompare(b.date)),
    paidLeavesPerMonth: this.paidLeavesPerMonth,
    workingDays: this.workingDays,
    maxDiscountPercent: this.maxDiscountPercent,
    feeDueDay: this.feeDueDay,
    admissionFee: Math.round(this.admissionFeePaisa / 100),
    admissionDueDays: this.admissionDueDays,
    bankName: this.bankName,
    bankAccountTitle: this.bankAccountTitle,
    bankAccountNo: this.bankAccountNo,
    updatedAt: this.updatedAt,
  };
};

export const Setting = mongoose.model('Setting', settingSchema);

export async function getRules() {
  let doc = await Setting.findOne({ key: 'rules' });
  if (!doc) doc = await Setting.create({ key: 'rules' });
  return doc;
}
