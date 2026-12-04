import mongoose from 'mongoose';

// A month's salary slip. Figures are copied when the slip is made, so later rule changes do not change it.
const slipSchema = new mongoose.Schema(
  {
    slipNo: { type: String, required: true, unique: true }, // SS-FSD-2611-9001
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    campus: { type: String, required: true },
    month: { type: String, required: true },
    name: String,
    designation: String,
    role: String,
    machineId: String,
    officeStart: String,
    officeEnd: String,
    salaryPaisa: Number,
    hourlyRatePaisa: Number,
    workingDays: Number,
    neededMinutes: Number,
    workedMinutes: Number,
    lateDays: Number,
    earlyDays: Number,
    absentDays: Number,
    paidLeaveDays: Number,
    paidLeavesAllowed: Number,
    missingOutDays: Number,
    notJoinedDays: Number,
    lateEarlyMinutes: Number,
    absentMinutes: Number,
    shortMinutes: Number,
    lateEarlyDeductionPaisa: Number,
    absentDeductionPaisa: Number,
    deductionPaisa: Number,
    payablePaisa: Number,
    madeBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    madeByName: String,
    madeAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

slipSchema.index({ user: 1, month: 1 }, { unique: true });
slipSchema.index({ campus: 1, month: 1 });

export const SalarySlip = mongoose.model('SalarySlip', slipSchema);
