import mongoose from 'mongoose';

const reviewSchema = new mongoose.Schema(
  {
    done: { type: Boolean, default: false },
    note: { type: String, default: '' },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    byName: { type: String, default: '' },
    at: { type: Date, default: null },
  },
  { _id: false }
);

// One staff member's end of day report. Sent once and then locked. Days with no report are worked out, not stored.
const eodSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    campus: { type: String, required: true },
    role: { type: String, required: true },
    name: { type: String, required: true },
    date: { type: String, required: true }, // YYYY-MM-DD
    text: { type: String, required: true, maxlength: 4000 },
    sentAt: { type: Date, default: Date.now },
    rmReview: { type: reviewSchema, default: () => ({}) }, // not used on a Regional Manager's own report
    saReview: { type: reviewSchema, default: () => ({}) },
  },
  { timestamps: true }
);

eodSchema.index({ user: 1, date: 1 }, { unique: true });
eodSchema.index({ campus: 1, date: -1 });

export const Eod = mongoose.model('Eod', eodSchema);
