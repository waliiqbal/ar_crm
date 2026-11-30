import { Schema, type ClientSession } from "mongoose";
import { defineModel } from "./_base";

/** Keys look like "KHI-receipt-2026" or "KHI-roll-26". */
const CounterSchema = new Schema(
  {
    key: { type: String, required: true, unique: true },
    seq: { type: Number, default: 0 },
  },
  { strict: true },
);

export const Counter = defineModel("Counter", CounterSchema, "counters");

/**
 * Atomically get the next number for a key. Two people calling at the same
 * moment always get different numbers. Never use count + 1.
 */
export async function nextSeq(key: string, session?: ClientSession): Promise<number> {
  const doc = await Counter.findOneAndUpdate(
    { key },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: "after", session },
  ).lean();
  return doc!.seq;
}
