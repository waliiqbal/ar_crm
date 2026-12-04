import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { DAY_NAMES, fmtDate, nm, t12 } from '../constants.js';
import { ErrorNote, Field, Loading, Panel, useLoad, useToast } from '../components/ui.jsx';

export default function Settings({ campuses }) {
  const { user } = useAuth();
  const isSA = user.role === 'super_admin';
  const { data, error, loading } = useLoad(() => api('/api/settings'), []);
  const [f, setF] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  useEffect(() => {
    if (data) setF(data.rules);
  }, [data]);

  if (loading || !f) return error ? <ErrorNote error={error} /> : <Loading />;

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const toggleDay = (d) => setF({ ...f, workingDays: f.workingDays.includes(d) ? f.workingDays.filter((x) => x !== d) : [...f.workingDays, d].sort() });

  const save = async (e) => {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      const r = await api('/api/settings', {
        method: 'PUT',
        body: { ...f, graceMinutes: Number(f.graceMinutes), studentGraceMinutes: Number(f.studentGraceMinutes), holidays: (f.holidays || []).filter((h) => h.date), paidLeavesPerMonth: Number(f.paidLeavesPerMonth), maxDiscountPercent: Number(f.maxDiscountPercent), feeDueDay: Number(f.feeDueDay), admissionFee: Number(f.admissionFee), admissionDueDays: Number(f.admissionDueDays) },
      });
      setF(r.rules);
      toast('Rules saved for all campuses');
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  };

  if (!isSA) {
    return (
      <>
        <Panel title="Rules" sub="Set by Super Admin. They apply to all campuses.">
          <dl className="facts">
            <div><dt>Office timing</dt><dd>{t12(f.officeStart)} – {t12(f.officeEnd)}</dd></div>
            <div><dt>Grace time for coming late</dt><dd>{f.graceMinutes} minutes</dd></div>
            <div><dt>Paid leaves per month</dt><dd>{f.paidLeavesPerMonth}</dd></div>
            <div><dt>Student late after class start</dt><dd>{f.studentGraceMinutes} minutes</dd></div>
            <div><dt>Holidays</dt><dd>{f.holidays?.length ? f.holidays.map((h) => `${fmtDate(h.date)}${h.name ? ` (${h.name})` : ''}`).join(', ') : 'None'}</dd></div>
            <div><dt>Working days</dt><dd>{f.workingDays.map((d) => DAY_NAMES[d].slice(0, 3)).join(', ')}</dd></div>
            <div><dt>Max discount staff can give</dt><dd>{f.maxDiscountPercent}%</dd></div>
            <div><dt>Fee due day</dt><dd>{f.feeDueDay} of every month</dd></div>
            <div><dt>Admission fee</dt><dd>PKR {nm(f.admissionFee)}, pay within {f.admissionDueDays} days</dd></div>
            <div><dt>Bank on vouchers</dt><dd>{f.bankName ? `${f.bankName} · ${f.bankAccountTitle} · ${f.bankAccountNo}` : 'Not set yet'}</dd></div>
          </dl>
        </Panel>
        <CampusList campuses={campuses} />
      </>
    );
  }

  return (
    <>
      <form className="panel" onSubmit={save}>
        <div className="ph">
          <div>
            <h2>Rules</h2>
            <p>Only Super Admin can change these. They apply to all campuses.</p>
          </div>
        </div>
        <ErrorNote error={err} />
        <span className="lbl">Staff timing and salary</span>
        <div className="form">
          <Field label="Office starts" id="s1">
            <input id="s1" type="time" required value={f.officeStart} onChange={set('officeStart')} />
          </Field>
          <Field label="Office ends" id="s2">
            <input id="s2" type="time" required value={f.officeEnd} onChange={set('officeEnd')} />
          </Field>
          <Field label="Grace time for coming late (minutes)" id="s3">
            <input id="s3" type="number" min="0" max="120" required value={f.graceMinutes} onChange={set('graceMinutes')} />
          </Field>
          <Field label="Paid leaves per month" id="s4">
            <input id="s4" type="number" min="0" max="10" required value={f.paidLeavesPerMonth} onChange={set('paidLeavesPerMonth')} />
          </Field>
        </div>
        <fieldset className="days">
          <legend className="lbl">Working days</legend>
          {DAY_NAMES.map((d, i) => (
            <label key={d} className="chk">
              <input type="checkbox" checked={f.workingDays.includes(i)} onChange={() => toggleDay(i)} /> {d}
            </label>
          ))}
        </fieldset>
        <span className="lbl">Holidays (no attendance, no short hours, for staff and students)</span>
        <div className="hol">
          {(f.holidays || []).map((h, i) => (
            <div className="row nowrap" key={i}>
              <input type="date" aria-label="Holiday date" value={h.date} onChange={(e) => setF({ ...f, holidays: f.holidays.map((x, j) => (j === i ? { ...x, date: e.target.value } : x)) })} />
              <input aria-label="Holiday name" value={h.name} placeholder="e.g. Eid ul Fitr" onChange={(e) => setF({ ...f, holidays: f.holidays.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} />
              <button className="btn s g" type="button" onClick={() => setF({ ...f, holidays: f.holidays.filter((_, j) => j !== i) })}>
                Remove
              </button>
            </div>
          ))}
          <div>
            <button className="btn s g" type="button" onClick={() => setF({ ...f, holidays: [...(f.holidays || []), { date: '', name: '' }] })}>
              + Add holiday
            </button>
          </div>
        </div>
        <span className="lbl">Students and fees</span>
        <div className="form">
          <Field label="Student is late after class start + (minutes)" id="s4b">
            <input id="s4b" type="number" min="0" max="120" required value={f.studentGraceMinutes} onChange={set('studentGraceMinutes')} />
          </Field>
          <Field label="Max discount staff can give (%)" id="s5" hint="More than this needs Super Admin approval.">
            <input id="s5" type="number" min="0" max="100" step="0.5" required value={f.maxDiscountPercent} onChange={set('maxDiscountPercent')} />
          </Field>
          <Field label="Fee due day of month" id="s6">
            <input id="s6" type="number" min="1" max="28" required value={f.feeDueDay} onChange={set('feeDueDay')} />
          </Field>
          <Field label="Admission fee, one time per student (PKR)" id="s7">
            <input id="s7" type="number" min="0" step="500" required value={f.admissionFee} onChange={set('admissionFee')} />
          </Field>
          <Field label="Days to pay the admission fee" id="s8">
            <input id="s8" type="number" min="1" max="60" required value={f.admissionDueDays} onChange={set('admissionDueDays')} />
          </Field>
        </div>
        <span className="lbl">Bank account printed on vouchers</span>
        <div className="form">
          <Field label="Bank" id="s9">
            <input id="s9" value={f.bankName} onChange={set('bankName')} placeholder="e.g. Meezan Bank" />
          </Field>
          <Field label="Account title" id="s10">
            <input id="s10" value={f.bankAccountTitle} onChange={set('bankAccountTitle')} placeholder="e.g. AR Aerospace" />
          </Field>
          <Field label="Account no. / IBAN" id="s11">
            <input id="s11" value={f.bankAccountNo} onChange={set('bankAccountNo')} />
          </Field>
        </div>
        <div className="row" style={{ marginTop: 16 }}>
          <button className="btn" type="submit" disabled={busy}>
            {busy ? 'Saving…' : 'Save rules'}
          </button>
        </div>
      </form>
      <CampusList campuses={campuses} />
    </>
  );
}

function CampusList({ campuses }) {
  return (
    <Panel title="Campuses">
      <div className="chips">
        {campuses.map((c) => (
          <span key={c.code} className="chip">
            <b>{c.name}</b> {c.code}
          </span>
        ))}
      </div>
    </Panel>
  );
}
