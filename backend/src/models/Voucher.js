import mongoose from 'mongoose';

const lineSchema = new mongoose.Schema(
  {
    label: { type: String, required: true },
    sub: { type: String, default: '' },
    amountPaisa: { type: Number, required: true }, // negative for a discount
    kind: { type: String, enum: ['admission', 'course', 'registration', 'discount'], required: true },
  },
  { _id: false }
);

/**
 * A fee voucher (bill). Once Admin marks it Paid, the same voucher shows a PAID stamp and is the proof of payment.
 *  admission: one per student, the one-time admission fee
 *  monthly:   course fees for one month (plus registration in a course's first month)
 */
const voucherSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ['admission', 'monthly'], required: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
    campus: { type: String, required: true },
    rollNo: { type: String, required: true },
    studentName: { type: String, required: true },
    month: { type: String, required: true }, // YYYY-MM (admission: the admission month)
    part: { type: Number, default: 1 }, // 2, 3 ... when a course is added after that month's voucher was paid
    voucherNo: { type: String, required: true, unique: true },
    lines: { type: [lineSchema], default: [] },
    totalPaisa: { type: Number, required: true },
    issuedOn: { type: String, required: true }, // YYYY-MM-DD
    dueDate: { type: String, required: true }, // YYYY-MM-DD
    status: { type: String, enum: ['unpaid', 'paid', 'cancelled'], default: 'unpaid' },
    payment: {
      paidOn: { type: String, default: null }, // YYYY-MM-DD
      method: { type: String, enum: ['cash', 'bank', null], default: null },
      reference: { type: String, default: '' },
      by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      byName: { type: String, default: '' },
      at: { type: Date, default: null },
    },
    // Kept when Super Admin undoes a payment.
    history: { type: [{ at: Date, byName: String, action: String, note: String }], default: [] },
  },
  { timestamps: true }
);

voucherSchema.index({ student: 1, type: 1, month: 1, part: 1 }, { unique: true });
voucherSchema.index({ campus: 1, type: 1, month: 1 });
voucherSchema.index({ status: 1, dueDate: 1 });

export const Voucher = mongoose.model('Voucher', voucherSchema);
