import mongoose from 'mongoose';

// An attendance (card scan) machine at a campus.
const deviceSchema = new mongoose.Schema(
  {
    campus: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    // How scans reach the CRM:
    //  adms   - the machine pushes to /iclock (ZKTeco "Cloud server" / ADMS)
    //  api    - a small program on a campus computer posts scans with the device token
    //  import - admin uploads the machine's export file
    mode: { type: String, enum: ['adms', 'api', 'import'], default: 'adms' },
    serialNumber: { type: String, trim: true, default: null }, // needed for adms
    token: { type: String, required: true, select: false }, // needed for api
    isActive: { type: Boolean, default: true },
    lastSeenAt: { type: Date, default: null },
    lastScanAt: { type: Date, default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

deviceSchema.index({ serialNumber: 1 }, { unique: true, partialFilterExpression: { serialNumber: { $type: 'string' } } });

deviceSchema.methods.toPublic = function toPublic({ withToken = false } = {}) {
  const out = {
    id: this._id.toString(),
    campus: this.campus,
    name: this.name,
    mode: this.mode,
    serialNumber: this.serialNumber,
    isActive: this.isActive,
    lastSeenAt: this.lastSeenAt,
    lastScanAt: this.lastScanAt,
    createdAt: this.createdAt,
  };
  if (withToken) out.token = this.token;
  return out;
};

export const Device = mongoose.model('Device', deviceSchema);
