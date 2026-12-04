import { useState } from 'react';
import { api } from '../api.js';
import { DAY_NAMES, fmtDate, fmtDateTime, monthLong, nm, t12 } from '../constants.js';
import { ErrorNote, Field, Modal, Pill, useLoad, useToast } from './ui.jsx';

/** Minutes as "7h 20m". */
export const hm = (min) => {
  const m = Math.round(min || 0);
  if (!m) return '0h';
  const h = Math.floor(m / 60);
  const r = m % 60;
  return `${h ? `${h}h` : ''}${h && r ? ' ' : ''}${r ? `${r}m` : ''}`;
};

export const dShort = (ymd) => new Date(`${ymd}T00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
export const dayShort = (wd) => DAY_NAMES[wd].slice(0, 3);
export const tt = (hhmm) => (hhmm ? t12(hhmm) : '—');

const TONE = {
  Present: 'ok',
  'On time': 'ok',
  'At work': 'ok',
  Done: 'ok',
  Late: 'wa',
  'Left early': 'wa',
  'Late + early': 'wa',
  'In progress': 'wa',
  Pass: 'ok',
  'Practise more': 'wa',
  'Needs help': 'no',
  Absent: 'no',
  'Missing check-out': 'no',
};
export const AttPill = ({ s }) => <Pill tone={TONE[s] || 'nu'}>{s}</Pill>;

/** Attendance bar with percent; red under 75%. */
export function PctBar({ pc }) {
  if (pc == null) return <span className="small">—</span>;
  return (
    <div className={`att${pc < 75 ? ' low' : ''}`}>
      <div className="bar">
        <i style={{ width: `${pc}%` }} />
      </div>
      <b>{pc}%</b>
    </div>
  );
}

const Fixed = ({ fix }) => (fix ? <span className="sub" title={`${fix.by} · ${fmtDateTime(fix.at)}`}>Corrected: {fix.reason}</span> : null);

/** Daily rows for a student month. onFix(day) opens the correction form (Instructor). */
export function StudentDays({ days, today, onFix, highlight }) {
  const list = [...days].filter((d) => d.date <= today || d.status === 'Holiday').reverse();
  return (
    <div className="scroll">
      <table className="tbl">
        <thead>
          <tr>
            <th>Date</th>
            <th>Day</th>
            <th>In time</th>
            <th>Out time</th>
            <th>Status</th>
            {onFix && <th className="c">Correct</th>}
          </tr>
        </thead>
        <tbody>
          {list.map((d) => {
            const can = onFix && d.status !== 'Off' && d.status !== 'Holiday' && d.status !== 'No class' && d.status !== 'Not started';
            return (
              <tr key={d.date} className={highlight === d.date ? 'hl' : ''}>
                <td className="nw">
                  <b>{fmtDate(d.date)}</b>
                </td>
                <td>{dayShort(d.weekday)}</td>
                <td className="nw">{tt(d.inTime)}</td>
                <td className="nw">{tt(d.outTime)}</td>
                <td>
                  <AttPill s={d.status} />
                  {d.note && <span className="sub">{d.note}</span>}
                  <Fixed fix={d.fix} />
                </td>
                {onFix && (
                  <td className="c">
                    {can && (
                      <button className="btn s g" type="button" onClick={() => onFix(d)}>
                        {d.fix ? 'Change' : 'Correct'}
                      </button>
                    )}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Daily rows for a staff month. */
export function StaffDays({ days, today, onFix, highlight }) {
  const list = [...days].filter((d) => d.date <= today || d.status === 'Holiday').reverse();
  return (
    <div className="scroll">
      <table className="tbl">
        <thead>
          <tr>
            <th>Date</th>
            <th>Day</th>
            <th>Check in</th>
            <th>Check out</th>
            <th className="c">Hours</th>
            <th className="c">Short</th>
            <th>Status</th>
            {onFix && <th className="c">Correct</th>}
          </tr>
        </thead>
        <tbody>
          {list.map((d) => {
            const off = !d.working;
            return (
              <tr key={d.date} className={highlight === d.date ? 'hl' : ''}>
                <td className="nw">
                  <b>{fmtDate(d.date)}</b>
                </td>
                <td>{dayShort(d.weekday)}</td>
                <td className="nw">{tt(d.checkIn)}</td>
                <td className="nw">{tt(d.checkOut)}</td>
                <td className="c">{off || !d.counted ? '—' : hm(d.workedMin)}</td>
                <td className="c">{d.shortMin ? <span style={{ color: 'var(--no)' }}>{hm(d.shortMin)}</span> : '—'}</td>
                <td>
                  <AttPill s={d.status} />
                  {d.note && <span className="sub">{d.note}</span>}
                  <Fixed fix={d.fix} />
                </td>
                {onFix && (
                  <td className="c">
                    {!off && d.status !== 'Not joined' && d.status !== 'Upcoming' && (
                      <button className="btn s g" type="button" onClick={() => onFix(d)}>
                        {d.fix ? 'Change' : 'Correct'}
                      </button>
                    )}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Correction form. kind = student (status) or staff (check in / out).
 * url = /api/attendance/students/:id or /api/attendance/staff/:id
 */
export function FixModal({ kind, url, day, who, onClose, onSaved }) {
  const toast = useToast();
  const cur = { Present: 'present', Late: 'late', Absent: 'absent', Leave: 'leave' }[day.status] || 'present';
  const [f, setF] = useState({ status: cur, checkIn: day.checkIn || '', checkOut: day.checkOut || '', reason: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const send = async (method) => {
    setErr('');
    setBusy(true);
    try {
      const body = method === 'DELETE' ? { reason: f.reason } : kind === 'student' ? { status: f.status, reason: f.reason } : { checkIn: f.checkIn || null, checkOut: f.checkOut || null, reason: f.reason };
      const r = await api(`${url}/days/${day.date}`, { method, body });
      toast(method === 'DELETE' ? 'Correction removed. The machine scans are used again.' : 'Day corrected. Saved in the activity log.');
      onSaved(r);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={`Correct ${fmtDate(day.date)}`}
      sub={`${who} · now: ${day.status}`}
      onClose={onClose}
      actions={
        <>
          {day.fix && (
            <button className="btn g" type="button" disabled={busy || f.reason.trim().length < 3} onClick={() => send('DELETE')}>
              Remove correction
            </button>
          )}
          <span className="sp" />
          <button className="btn g" type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="btn" type="button" disabled={busy} onClick={() => send('PUT')}>
            {busy ? 'Saving…' : 'Save correction'}
          </button>
        </>
      }
    >
      <ErrorNote error={err} />
      <p className="small" style={{ marginTop: 0 }}>
        Only for mistakes: the machine missed a scan or the card was forgotten. Who changed it, when and why is saved in the activity log.
        {day.scans?.length ? ` Machine scans this day: ${day.scans.map(t12).join(', ')}.` : ''}
      </p>
      {kind === 'student' ? (
        <div className="seg" role="radiogroup" aria-label="Status">
          {[
            ['present', 'Present'],
            ['late', 'Late'],
            ['absent', 'Absent'],
            ['leave', 'Leave'],
          ].map(([v, l]) => (
            <label key={v} className={f.status === v ? 'on' : ''}>
              <input type="radio" name="fixst" value={v} checked={f.status === v} onChange={set('status')} /> {l}
            </label>
          ))}
        </div>
      ) : (
        <div className="form">
          <Field label="Check in" id="fxi" hint="Leave empty to mark absent">
            <input id="fxi" type="time" value={f.checkIn} onChange={set('checkIn')} />
          </Field>
          <Field label="Check out" id="fxo">
            <input id="fxo" type="time" value={f.checkOut} onChange={set('checkOut')} />
          </Field>
        </div>
      )}
      {kind === 'student' && <p className="small">Leave = approved leave. It does not count for or against the attendance percentage.</p>}
      <Field label="Reason" id="fxr" hint="Required. For example: machine was down, card forgotten, meeting at head office.">
        <textarea id="fxr" rows={2} value={f.reason} onChange={set('reason')} maxLength={300} />
      </Field>
    </Modal>
  );
}

/** Printable salary slip. */
export function SlipPaper({ s, campusName }) {
  const rate = s.hourlyRate;
  const lateEarly = s.lateEarlyMinutes;
  const absentDaysShort = s.absentDays + s.notJoinedDays;
  return (
    <div className="vp">
      <header className="vp-h">
        <div className="vp-brand">
          <div>
            <b>AR Aerospace</b>
            <span>{campusName} campus</span>
          </div>
        </div>
        <div className="vp-r">
          <b>SALARY SLIP</b>
          <span>{s.slipNo}</span>
        </div>
      </header>
      <dl className="vp-f">
        <div>
          <dt>Name</dt>
          <dd>{s.name}</dd>
        </div>
        <div>
          <dt>Designation</dt>
          <dd>{s.designation}</dd>
        </div>
        <div>
          <dt>Month</dt>
          <dd>{monthLong(s.month)}</dd>
        </div>
        <div>
          <dt>Office timing</dt>
          <dd>
            {t12(s.officeStart)} – {t12(s.officeEnd)}
          </dd>
        </div>
        <div>
          <dt>Hourly rate</dt>
          <dd>PKR {nm(rate)}</dd>
        </div>
        <div>
          <dt>Machine ID</dt>
          <dd>{s.machineId || '—'}</dd>
        </div>
      </dl>
      <b className="slip-h">Attendance</b>
      <dl className="vp-f four">
        <div>
          <dt>Working days</dt>
          <dd>{s.workingDays}</dd>
        </div>
        <div>
          <dt>Hours needed</dt>
          <dd>{hm(s.neededMinutes)}</dd>
        </div>
        <div>
          <dt>Hours worked</dt>
          <dd>{hm(s.workedMinutes)}</dd>
        </div>
        <div>
          <dt>Short hours</dt>
          <dd>{hm(s.shortMinutes)}</dd>
        </div>
        <div>
          <dt>Late days</dt>
          <dd>{s.lateDays}</dd>
        </div>
        <div>
          <dt>Left early days</dt>
          <dd>{s.earlyDays}</dd>
        </div>
        <div>
          <dt>Absent days</dt>
          <dd>{s.absentDays}</dd>
        </div>
        <div>
          <dt>Paid leave used</dt>
          <dd>
            {s.paidLeaveDays} of {s.paidLeavesAllowed}
          </dd>
        </div>
      </dl>
      <table className="vp-t">
        <thead>
          <tr>
            <th>Description</th>
            <th className="n">Amount (PKR)</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              Basic salary<span className="sub">Monthly salary</span>
            </td>
            <td className="n">{nm(s.salary)}</td>
          </tr>
          {lateEarly > 0 && (
            <tr>
              <td>
                Late coming and early leaving{s.missingOutDays ? ', no check-out' : ''}
                <span className="sub">
                  {hm(lateEarly)} × {nm(rate)} per hour
                </span>
              </td>
              <td className="n">− {nm(s.lateEarlyDeduction)}</td>
            </tr>
          )}
          {s.absentMinutes > 0 && (
            <tr>
              <td>
                Absent days (after paid leave){s.notJoinedDays ? `, incl. ${s.notJoinedDays} before joining` : ''}
                <span className="sub">
                  {absentDaysShort} day{absentDaysShort === 1 ? '' : 's'} · {hm(s.absentMinutes)} × {nm(rate)} per hour
                </span>
              </td>
              <td className="n">− {nm(s.absentDeduction)}</td>
            </tr>
          )}
        </tbody>
        <tfoot>
          <tr>
            <td>Net salary payable</td>
            <td className="n">{nm(s.payable)}</td>
          </tr>
        </tfoot>
      </table>
      <p className="vp-foot">
        Computer generated salary slip based on the attendance machine. Made by {s.madeByName} on {fmtDateTime(s.madeAt)}. Questions about attendance: contact HR within 7 days.
      </p>
    </div>
  );
}

export function SlipModal({ id, campuses, onClose }) {
  const state = useLoad(() => api(`/api/salaries/slips/${id}`), [id]);
  const s = state.data?.slip;
  const cname = (c) => campuses.find((x) => x.code === c)?.name || c;
  return (
    <Modal
      title="Salary slip"
      sub={s ? `${s.name} · ${monthLong(s.month)}` : ''}
      onClose={onClose}
      actions={
        <button className="btn g" type="button" onClick={() => window.print()} disabled={!s}>
          Print or save as PDF
        </button>
      }
    >
      <ErrorNote error={state.error} />
      {s && (
        <div className="print-area">
          <SlipPaper s={s} campusName={cname(s.campus)} />
        </div>
      )}
    </Modal>
  );
}

/** Month picker options: this month and the 11 before. */
export function MonthSelect({ id, value, onChange, months, label = 'Month' }) {
  return (
    <Field label={label} id={id}>
      <select id={id} value={value} onChange={onChange}>
        {months.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </Field>
  );
}
