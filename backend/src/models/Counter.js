import mongoose from 'mongoose';

// Atomic counters (staff machine IDs now, roll numbers and voucher numbers later).
const counterSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  seq: { type: Number, default: 0 },
});

export const Counter = mongoose.model('Counter', counterSchema);

/** Returns base + 1, base + 2, ... for each call with the same key. Safe when two requests run at once. */
export async function nextSeq(key, base = 0) {
  const doc = await Counter.findOneAndUpdate({ _id: key }, { $inc: { seq: 1 } }, { new: true, upsert: true });
  return base + doc.seq;
}
