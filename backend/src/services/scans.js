import { Scan } from '../models/Scan.js';
import { User } from '../models/User.js';
import { parseMachineTime } from '../utils/time.js';

/**
 * Saves scans for one campus. The same scan (campus + machine ID + time) is stored once,
 * so a machine can safely send the same data again.
 * rows: [{ machineUserId, at: Date, raw }]
 */
export async function ingestScans({ campus, deviceId = null, source, rows }) {
  const clean = rows.filter((r) => r && r.machineUserId && r.at instanceof Date && !Number.isNaN(r.at.getTime()));
  if (!clean.length) return { received: rows.length, saved: 0, duplicates: 0, skipped: rows.length, unknownIds: [] };

  const ids = [...new Set(clean.map((r) => r.machineUserId))];
  const users = await User.find({ campus, machineId: { $in: ids } }).select('_id machineId');
  const byId = new Map(users.map((u) => [u.machineId, u._id]));

  const ops = clean.map((r) => ({
    updateOne: {
      filter: { campus, machineUserId: r.machineUserId, at: r.at },
      update: { $setOnInsert: { campus, machineUserId: r.machineUserId, at: r.at, device: deviceId, source, user: byId.get(r.machineUserId) || null, raw: (r.raw || '').slice(0, 300) } },
      upsert: true,
    },
  }));
  let saved = 0;
  for (let i = 0; i < ops.length; i += 500) {
    const res = await Scan.bulkWrite(ops.slice(i, i + 500), { ordered: false });
    saved += res.upsertedCount || 0;
  }
  return {
    received: rows.length,
    saved,
    duplicates: clean.length - saved,
    skipped: rows.length - clean.length,
    unknownIds: ids.filter((id) => !byId.has(id)),
  };
}

const ID_HEADERS = ['pin', 'user id', 'userid', 'user_id', 'ac-no.', 'ac-no', 'ac no', 'no.', 'enroll no', 'enrollno', 'enroll no.', 'emp id', 'employee id', 'id', 'roll no', 'roll no.'];
const DT_HEADERS = ['date/time', 'datetime', 'date time', 'checktime', 'check time', 'punch time', 'time'];
const DATE_HEADERS = ['date'];

const DT_RE = /^(\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{4})[ T]\d{1,2}:\d{2}(:\d{2})?(\s*[AaPp][Mm])?$/;

/** Accepts 2026-12-04 09:12:33, 2026/12/04 9:12, 04/12/2026 09:12 (day first) and 12-hour times. */
export function normaliseDateTime(s) {
  let str = String(s).trim().replace(/\s+/g, ' ');
  const ampm = /\s*([AaPp])[Mm]$/.exec(str);
  str = str.replace(/\s*[AaPp][Mm]$/, '');
  const [d, t] = str.split(/[ T]/);
  if (!d || !t) return null;
  let y, mo, da;
  let m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(d);
  if (m) [, y, mo, da] = m;
  else if ((m = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(d))) [, da, mo, y] = m;
  else return null;
  let [hh, mi, ss = '00'] = t.split(':');
  let h = Number(hh);
  if (ampm) {
    const pm = ampm[1].toLowerCase() === 'p';
    if (pm && h < 12) h += 12;
    if (!pm && h === 12) h = 0;
  }
  return parseMachineTime(`${y}-${mo}-${da} ${String(h).padStart(2, '0')}:${mi}:${ss}`);
}

/**
 * Reads a machine export or ZKTeco ATTLOG text into rows.
 * Works with: "ID<TAB>2026-12-04 09:12:33<TAB>...", "ID,2026-12-04 09:12", and CSV files with a header row.
 */
export function parseScanText(text) {
  const lines = String(text).replace(/^﻿/, '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return [];
  const split = (l) => (l.includes('\t') ? l.split('\t') : l.split(/[,;]/)).map((x) => x.trim().replace(/^"|"$/g, ''));

  // Header row?
  const head = split(lines[0]).map((h) => h.toLowerCase());
  let idCol = -1;
  let dtCol = -1;
  let dateCol = -1;
  if (!head.some((h) => DT_RE.test(h))) {
    idCol = ID_HEADERS.map((n) => head.indexOf(n)).find((i) => i >= 0) ?? -1;
    dtCol = DT_HEADERS.map((n) => head.indexOf(n)).find((i) => i >= 0) ?? -1;
    dateCol = DATE_HEADERS.map((n) => head.indexOf(n)).find((i) => i >= 0) ?? -1;
  }
  const hasHeader = idCol >= 0 && (dtCol >= 0 || dateCol >= 0);
  const body = hasHeader ? lines.slice(1) : lines;

  return body.map((line) => {
    const cells = split(line);
    let id;
    let dtStr;
    if (hasHeader) {
      id = cells[idCol];
      dtStr = dtCol >= 0 && dateCol >= 0 && dtCol !== dateCol && !DT_RE.test(cells[dateCol] || '') ? `${cells[dateCol]} ${cells[dtCol]}` : cells[dtCol >= 0 ? dtCol : dateCol];
    } else {
      // No header: first cell is the ID, the date-time is the first cell that looks like one
      // (or a date cell followed by a time cell).
      id = cells[0];
      const i = cells.findIndex((c, k) => k > 0 && DT_RE.test(c));
      if (i > 0) dtStr = cells[i];
      else {
        const j = cells.findIndex((c, k) => k > 0 && /^(\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{4})$/.test(c));
        if (j > 0 && cells[j + 1]) dtStr = `${cells[j]} ${cells[j + 1]}`;
      }
    }
    const machineUserId = String(id || '').trim().replace(/^0+(?=\d)/, '');
    return { machineUserId: /^[A-Za-z0-9-]{1,20}$/.test(machineUserId) ? machineUserId : '', at: dtStr ? normaliseDateTime(dtStr) : null, raw: line };
  });
}

/** After a person gets a machine ID, link the scans that arrived before they were added. */
export async function linkEarlierScans({ campus, machineId, userId }) {
  if (!machineId) return 0;
  const r = await Scan.updateMany({ campus, machineUserId: String(machineId), user: null }, { $set: { user: userId } });
  return r.modifiedCount || 0;
}
