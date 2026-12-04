import mongoose from 'mongoose';

// Fee income comes from Paid vouchers and salaries from salary slips. Everything else is entered here.
export const EXPENSE_CATEGORIES = ['Rent', 'Electricity and gas', 'Internet and phone', 'Maintenance', 'Stationery', 'Marketing', 'Other expense'];
export const INCOME_CATEGORIES = ['Exam and retake fees', 'Other income'];

const entrySchema = new mongoose.Schema(
  {
    kind: { type: String, enum: ['income', 'expense'], required: true },
    campus: { type: String, required: true },
    date: { type: String, required: true }, // YYYY-MM-DD
    month: { type: String, required: true }, // YYYY-MM
    category: { type: String, required: true },
    description: { type: String, default: '', maxlength: 300 },
    amountPaisa: { type: Number, required: true, min: 1 },
    method: { type: String, enum: ['cash', 'bank'], default: 'cash' },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    byName: String,
  },
  { timestamps: true }
);

entrySchema.index({ campus: 1, month: 1, kind: 1 });

export const FinanceEntry = mongoose.model('FinanceEntry', entrySchema);
