import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { ROLES } from '../config/constants.js';
import { allow, assertCampus, campusScope } from '../middleware/auth.js';
import { Campus } from '../models/Campus.js';
import { Device } from '../models/Device.js';
import { Scan } from '../models/Scan.js';
import { ingestScans, parseScanText } from '../services/scans.js';
import { audit } from '../utils/audit.js';
import { badRequest, notFound, parse } from '../utils/http.js';
import { randomToken } from '../utils/password.js';
import { dayRange } from '../utils/time.js';

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });
const VIEW = [ROLES.SUPER_ADMIN, ROLES.REGIONAL_MANAGER, ROLES.ADMIN, ROLES.HR];

const deviceSchema = z.object({
  campus: z.string().trim().toUpperCase(),
  name: z.string().trim().min(2, 'Enter a name, for example "Main gate".').max(60),
  mode: z.enum(['adms', 'api', 'import']),
  serialNumber: z.string().trim().max(40).optional().nullable(),
  isActive: z.boolean().optional(),
});

async function loadDevice(req) {
  const d = await Device.findById(req.params.id);
  if (!d) throw notFound('Machine not found.');
  assertCampus(req.user, d.campus);
  return d;
}

router.get('/', allow(...VIEW), async (req, res) => {
  const scope = campusScope(req.user);
  const devices = await Device.find(scope ? { campus: { $in: scope } } : {}).sort({ campus: 1, name: 1 });
  res.json({ devices: devices.map((d) => d.toPublic()) });
});

router.post('/', allow(ROLES.SUPER_ADMIN), async (req, res) => {
  const body = parse(deviceSchema, req.body);
  if (!(await Campus.exists({ code: body.campus }))) throw badRequest('Choose a valid campus.');
  const serial = body.serialNumber ? body.serialNumber.trim() : null;
  if (body.mode === 'adms' && !serial) throw badRequest('Enter the machine serial number (SN). It is on the sticker or in the machine menu.');
  const device = await Device.create({ campus: body.campus, name: body.name, mode: body.mode, serialNumber: serial, token: randomToken(), createdBy: req.user._id });
  await audit(req, { action: 'device.create', entity: 'Device', entityId: device._id, campus: device.campus, details: { name: device.name, mode: device.mode } });
  res.status(201).json({ device: device.toPublic({ withToken: true }) });
});

router.patch('/:id', allow(ROLES.SUPER_ADMIN), async (req, res) => {
  const body = parse(deviceSchema.partial(), req.body);
  const device = await loadDevice(req);
  for (const k of ['name', 'mode', 'isActive']) if (body[k] !== undefined) device[k] = body[k];
  if (body.serialNumber !== undefined) device.serialNumber = body.serialNumber ? body.serialNumber.trim() : null;
  if (device.mode === 'adms' && !device.serialNumber) throw badRequest('A machine that pushes (ADMS) needs its serial number.');
  await device.save();
  await audit(req, { action: 'device.update', entity: 'Device', entityId: device._id, campus: device.campus, details: body });
  res.json({ device: device.toPublic() });
});

router.get('/:id/token', allow(ROLES.SUPER_ADMIN), async (req, res) => {
  const device = await Device.findById(req.params.id).select('+token');
  if (!device) throw notFound('Machine not found.');
  res.json({ token: device.token });
});

router.post('/:id/rotate-token', allow(ROLES.SUPER_ADMIN), async (req, res) => {
  const device = await Device.findById(req.params.id).select('+token');
  if (!device) throw notFound('Machine not found.');
  device.token = randomToken();
  await device.save();
  await audit(req, { action: 'device.rotate_token', entity: 'Device', entityId: device._id, campus: device.campus });
  res.json({ token: device.token });
});

// Backup: upload the file exported from the machine (CSV or ATTLOG .dat / .txt).
router.post('/:id/import', allow(ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.HR), upload.single('file'), async (req, res) => {
  const device = await loadDevice(req);
  if (!req.file) throw badRequest('Choose the file exported from the machine.');
  const rows = parseScanText(req.file.buffer.toString('utf8'));
  if (!rows.length) throw badRequest('The file is empty.');
  const result = await ingestScans({ campus: device.campus, deviceId: device._id, source: 'import', rows });
  if (result.saved) {
    device.lastScanAt = new Date();
    await device.save();
  }
  await audit(req, { action: 'device.import', entity: 'Device', entityId: device._id, campus: device.campus, details: { file: req.file.originalname, ...result, unknownIds: result.unknownIds.slice(0, 50) } });
  res.json({ result });
});

export default router;

// ---- Scans list ----
export const scansRouter = Router();

scansRouter.get('/', allow(...VIEW), async (req, res) => {
  const q = {};
  const scope = campusScope(req.user);
  if (scope) q.campus = { $in: scope };
  else if (req.query.campus && req.query.campus !== 'ALL') q.campus = String(req.query.campus).toUpperCase();
  if (req.query.date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(req.query.date))) throw badRequest('Use YYYY-MM-DD for the date.');
    const { start, end } = dayRange(String(req.query.date));
    q.at = { $gte: start, $lt: end };
  }
  if (req.query.unknown === 'true') q.user = null;
  if (req.query.machineUserId) q.machineUserId = String(req.query.machineUserId).trim();
  const limit = Math.min(Number(req.query.limit) || 200, 1000);
  const scans = await Scan.find(q).sort({ at: -1 }).limit(limit).populate('user', 'name role').populate('device', 'name');
  res.json({
    scans: scans.map((s) => ({
      id: s._id.toString(),
      campus: s.campus,
      machineUserId: s.machineUserId,
      at: s.at,
      source: s.source,
      device: s.device ? s.device.name : null,
      user: s.user ? { id: s.user._id.toString(), name: s.user.name, role: s.user.role } : null,
    })),
  });
});
