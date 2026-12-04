import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { ROLE_LABELS, fmtDateTime, monthLong, nm, recentMonths } from '../constants.js';
import { MonthSelect, SlipModal, hm } from '../components/Att.jsx';
import { Empty, ErrorNote, Field, Loading, Panel, Pill, useLoad, useToast } from '../components/ui.jsx';
import { RoleSelect, StaffAttendanceDetail } from './StaffAttendance.jsx';
import { Kpi, StudentAttendanceDetail } from './StudentAttendance.jsx';

/** Salaries (HR, Super Admin): hourly calculation per staff member, Make salary slips, open each slip. */
export default function Salaries({ campuses }) {
  const { user } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const isSA = user.role === 'super_admin';
  const all = recentMonths();
  // Last month by default: that is the one whose slips get made.
  const blank = { campus: 'ALL', month: all[1][0], role: 'all', q: '' };
  const [flt, setFlt] = useState(blank);
  const [slip, setSlip] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setFlt({ ...flt, [k]: e.target.value });
  const qs = new URLSearchParams(flt);
  const { data, error, loading, reload } = useLoad(() => api(`/api/salaries?${qs}`), [qs.toString()]);
  const cname = (c) => campuses.find((x) => x.code === c)?.name || c;
  const multi = isSA && flt.campus === 'ALL';

  const make = async () => {
    if (data.totals.missingOutDays && !window.confirm(`${data.totals.missingOutDays} day(s) have no check-out and are counted as short. Make the slips anyway?`)) return;
    setBusy(true);
    try {
      const r = await api('/api/salaries/slips', { method: 'POST', body: { month: flt.month, campus: isSA ? flt.campus : undefined } });
      toast(r.replaced ? `Slips made again with the latest attendance (${r.made + r.replaced}).` : `${r.made} salary slips made.`);
      reload();
    } catch (e) {
      toast(e.message, 'no');
    } finally {
      setBusy(false);
    }
  };

  const t = data?.totals;
  return (
    <>
      <div className="filters">
        {isSA && (
          <Field label="Campus" id="yc">
            <select id="yc" value={flt.campus} onChange={set('campus')}>
              <option value="ALL">All campuses</option>
              {campuses.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <MonthSelect id="ym" value={flt.month} onChange={set('month')} months={all} />
        <RoleSelect value={flt.role} onChange={set('role')} />
        <Field label="Staff name" id="yq">
          <input id="yq" type="search" value={flt.q} onChange={set('q')} placeholder="Search name" />
        </Field>
        <button className="btn g" type="button" onClick={() => setFlt(blank)}>
          Clear filters
        </button>
      </div>
      {t && (
        <div className="cards">
          <Kpi label="Staff" v={t.staff} />
          <Kpi label="Total salary" v={nm(t.salary)} />
          <Kpi label="Total deduction" v={nm(t.deduction)} color="var(--no)" sub={`${hm(t.shortMinutes)} short`} />
          <Kpi label="Total payable" v={nm(t.payable)} />
        </div>
      )}
      {data && !data.monthOver && <div className="note warn">{monthLong(flt.month)} is still running. Figures so far; today and later days are not counted yet. Slips can be made after the month ends.</div>}
      <Panel
        title={`Salaries · ${monthLong(flt.month)}`}
        sub={data?.slipsMade ? 'Slips made · open each from the Slip button' : 'Click a name for the daily detail'}
        actions={
          data?.monthOver &&
          data.rows.length > 0 && (
            <button className="btn s" type="button" disabled={busy} onClick={make}>
              {busy ? 'Making…' : data.slipsMade ? 'Make slips again' : 'Make salary slips'}
            </button>
          )
        }
      >
        <ErrorNote error={error} />
        {loading && !data ? (
          <Loading />
        ) : data?.rows.length ? (
          <div className="scroll">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Staff</th>
                  {multi && <th>Campus</th>}
                  <th className="n">Salary</th>
                  <th className="n">Hours needed</th>
                  <th className="n">Hours worked</th>
                  <th className="c">Paid leave</th>
                  <th className="n">Short hours</th>
                  <th className="n">Deduction</th>
                  <th className="n">Payable</th>
                  <th className="c">Slip</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((x) => {
                  const go = () => nav(`/staff-attendance/${x.staff.id}?month=${flt.month}&back=salaries`);
                  return (
                    <tr key={x.staff.id} className="clk" tabIndex={0} onClick={go} onKeyDown={(e) => e.key === 'Enter' && go()}>
                      <td>
                        <b>{x.staff.name}</b>
                        <span className="sub">
                          {x.staff.designation || ROLE_LABELS[x.staff.role]} · {nm(x.hourlyRate)}/hour
                        </span>
                      </td>
                      {multi && <td>{cname(x.staff.campus)}</td>}
                      <td className="n">{nm(x.salary)}</td>
                      <td className="n">{hm(x.neededMinutes)}</td>
                      <td className="n">{hm(x.workedMinutes)}</td>
                      <td className="c">{x.paidLeaveDays}</td>
                      <td className="n">
                        {hm(x.shortMinutes)}
                        {x.missingOutDays ? <span className="sub">{x.missingOutDays} no check-out</span> : null}
                      </td>
                      <td className="n" style={{ color: x.deduction ? 'var(--no)' : undefined }}>
                        {x.deduction ? `− ${nm(x.deduction)}` : '0'}
                      </td>
                      <td className="n">
                        <b>{nm(x.payable)}</b>
                      </td>
                      <td className="c" onClick={(e) => e.stopPropagation()}>
                        {x.slip ? (
                          <>
                            <button className="btn s g" type="button" onClick={() => setSlip(x.slip.id)}>
                              Slip
                            </button>
                            {x.slip.changed && (
                              <span className="sub" title="Attendance was corrected after the slip was made">
                                <Pill tone="wa">Changed</Pill>
                              </span>
                            )}
                          </>
                        ) : (
                          <span className="small">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={multi ? 2 : 1}>Total (PKR)</td>
                  <td className="n">{nm(t.salary)}</td>
                  <td />
                  <td />
                  <td />
                  <td className="n">{hm(t.shortMinutes)}</td>
                  <td className="n">− {nm(t.deduction)}</td>
                  <td className="n">{nm(t.payable)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        ) : (
          <Empty title="No staff match these filters." />
        )}
      </Panel>
      <p className="small" style={{ margin: 0 }}>
        Hours needed = working days × office hours a day. Hourly rate = salary ÷ hours needed. Short hours = late minutes (after the grace time) + early minutes + absent days, after the paid leave. Deduction = short hours × hourly rate. Extra time is not counted. If HR corrects attendance after the slips are made, the row shows Changed: use Make slips again.
      </p>
      {slip && <SlipModal id={slip} campuses={campuses} onClose={() => setSlip(null)} />}
    </>
  );
}

/** Staff: my salary slips. */
export function MySlips({ campuses }) {
  const { data, error, loading } = useLoad(() => api('/api/salaries/my-slips'), []);
  const [slip, setSlip] = useState(null);
  if (loading && !data) return <Loading />;
  if (error) return <ErrorNote error={error} />;
  return (
    <>
      <Panel title="My salary slips" sub="HR makes the slips after each month ends">
        {data.slips.length ? (
          <div className="scroll">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Month</th>
                  <th>Slip no.</th>
                  <th className="n">Salary</th>
                  <th className="n">Short hours</th>
                  <th className="n">Deduction</th>
                  <th className="n">Payable</th>
                  <th className="c" />
                </tr>
              </thead>
              <tbody>
                {data.slips.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <b>{monthLong(s.month)}</b>
                      <span className="sub">made {fmtDateTime(s.madeAt)}</span>
                    </td>
                    <td className="nw">{s.slipNo}</td>
                    <td className="n">{nm(s.salary)}</td>
                    <td className="n">{hm(s.shortMinutes)}</td>
                    <td className="n">{s.deduction ? `− ${nm(s.deduction)}` : '0'}</td>
                    <td className="n">
                      <b>{nm(s.payable)}</b>
                    </td>
                    <td className="c">
                      <button className="btn s g" type="button" onClick={() => setSlip(s.id)}>
                        Open slip
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="No salary slips yet.">They appear here after HR makes them for a finished month.</Empty>
        )}
      </Panel>
      {slip && <SlipModal id={slip} campuses={campuses} onClose={() => setSlip(null)} />}
    </>
  );
}

/** Own attendance: students see class attendance, staff see check in / out and short hours. */
export function MyAttendance() {
  const { user } = useAuth();
  return user.role === 'student' ? <StudentAttendanceDetail self /> : <StaffAttendanceDetail self />;
}
