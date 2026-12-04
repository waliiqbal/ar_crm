import mongoose from 'mongoose';

export const LEAD_SOURCES = ['Walk-in', 'Phone call', 'WhatsApp', 'Facebook', 'Instagram', 'Website', 'Referral', 'Other'];
export const LEAD_STATUSES = ['New', 'Contacted', 'Interested', 'Visit booked', 'Admitted', 'Lost'];
export const LEAD_CLOSED = ['Admitted', 'Lost'];

const followUpSchema = new mongoose.Schema(
  {
    at: { type: Date, default: Date.now },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    byName: { type: String, default: '' },
    status: { type: String, enum: LEAD_STATUSES, required: true },
    text: { type: String, required: true, trim: true, maxlength: 1000 },
  },
  { _id: true }
);

const leadSchema = new mongoose.Schema(
  {
    campus: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
    source: { type: String, enum: LEAD_SOURCES, default: 'Walk-in' },
    status: { type: String, enum: LEAD_STATUSES, default: 'New' },
    // Local date (YYYY-MM-DD) of the next call. Empty once the lead is closed.
    nextCall: { type: String, default: null },
    note: { type: String, trim: true, default: '', maxlength: 500 },
    // Local date (YYYY-MM-DD) the lead came in. Used by the month and date filters.
    date: { type: String, required: true },
    followUps: { type: [followUpSchema], default: [] },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

leadSchema.index({ campus: 1, date: -1 });
leadSchema.index({ campus: 1, nextCall: 1 });

leadSchema.methods.toPublic = function toPublic({ withHistory = false } = {}) {
  const out = {
    id: this._id.toString(),
    campus: this.campus,
    name: this.name,
    phone: this.phone,
    source: this.source,
    status: this.status,
    nextCall: this.nextCall,
    note: this.note,
    date: this.date,
    followUpCount: this.followUps.length,
    updatedAt: this.updatedAt,
  };
  if (withHistory) {
    out.followUps = [...this.followUps]
      .sort((a, b) => b.at - a.at)
      .map((f) => ({ id: f._id.toString(), at: f.at, byName: f.byName, status: f.status, text: f.text }));
  }
  return out;
};

export const Lead = mongoose.model('Lead', leadSchema);
