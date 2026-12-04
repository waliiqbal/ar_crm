import express, { Router } from 'express';
import { z } from 'zod';
import { Device } from '../models/Device.js';
import { ingestScans, normaliseDateTime, parseScanText } from '../services/scans.js';
import { parse, unauthorized } from '../utils/http.js';

/**
 * ZKTeco "Cloud server" / ADMS push protocol.
 * On the machine: Menu → Comm. → Cloud Server Setting → Server address = this API's host, port = its port.
 * The machine then calls /iclock/cdata, /iclock/getrequest and posts ATTLOG lines.
 */
export const iclockRouter = Router();
iclockRouter.use(express.text({ type: () => true, limit: '2mb' }));

const findAdms = async (sn) => (sn ? Device.findOne({ serialNumber: String(sn).trim(), isActive: true }) : null);

iclockRouter.get('/cdata', async (req, res) => {
  const sn = String(req.query.SN || '');
  const device = await findAdms(sn);
  res.type('text/plain');
  if (!device) return res.status(404).send('Unknown device');
  device.lastSeenAt = new Date();
  await device.save();
  res.send(
    [
      `GET OPTION FROM: ${sn}`,
      'ATTLOGStamp=None',
      'OPERLOGStamp=9999',
      'ATTPHOTOStamp=None',
      'ErrorDelay=30',
      'Delay=10',
      'TransTimes=00:00;14:05',
      'TransInterval=1',
      'TransFlag=TransData AttLog',
      'TimeZone=5',
      'Realtime=1',
      'Encrypt=None',
    ].join('\n')
  );
});

iclockRouter.post('/cdata', async (req, res) => {
  const device = await findAdms(req.query.SN);
  res.type('text/plain');
  if (!device) return res.status(404).send('Unknown device');
  device.lastSeenAt = new Date();
  const table = String(req.query.table || '').toUpperCase();
  if (table !== 'ATTLOG') {
    await device.save();
    return res.send('OK');
  }
  const rows = parseScanText(typeof req.body === 'string' ? req.body : '');
  const result = await ingestScans({ campus: device.campus, deviceId: device._id, source: 'adms', rows });
  if (result.saved) device.lastScanAt = new Date();
  await device.save();
  res.send(`OK: ${rows.length}`);
});

iclockRouter.get('/getrequest', async (req, res) => {
  const device = await findAdms(req.query.SN);
  if (device) {
    device.lastSeenAt = new Date();
    await device.save();
  }
  res.type('text/plain').send('OK');
});

iclockRouter.post('/devicecmd', (_req, res) => res.type('text/plain').send('OK'));

/**
 * For a small program on a campus computer that reads the machine and forwards scans.
 * POST /api/machine/scans  with header  X-Device-Token: <token from the Machines page>
 * Body: { "scans": [ { "userId": "9001", "time": "2026-12-04 09:02:11" } ] }   (time is campus local time)
 */
export const machineApiRouter = Router();

machineApiRouter.post('/scans', async (req, res) => {
  const token = req.get('x-device-token');
  if (!token) throw unauthorized('Missing X-Device-Token header.');
  const device = await Device.findOne({ token, isActive: true }).select('+token');
  if (!device) throw unauthorized('Unknown or inactive machine token.');
  const body = parse(
    z.object({ scans: z.array(z.object({ userId: z.union([z.string(), z.number()]).transform(String), time: z.string() })).min(1).max(5000) }),
    req.body
  );
  const rows = body.scans.map((s) => ({ machineUserId: s.userId.trim().replace(/^0+(?=\d)/, ''), at: normaliseDateTime(s.time), raw: `${s.userId}\t${s.time}` }));
  const result = await ingestScans({ campus: device.campus, deviceId: device._id, source: 'api', rows });
  device.lastSeenAt = new Date();
  if (result.saved) device.lastScanAt = new Date();
  await device.save();
  res.json({ result });
});
