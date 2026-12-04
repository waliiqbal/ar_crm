import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { ROLE_LABELS, fmtDate, monthLong, nm, recentMonths, t12, todayPk } from '../constants.js';
import { AttPill, FixModal, MonthSelect, StaffDays, dayShort, hm, tt } from '../components/Att.jsx';
import { Empty, ErrorNote, Field, Loading, Pager, Panel, useLoad } from '../components/ui.jsx';
import { Kpi } from './StudentAttendance.jsx';

const daysUpTo = (ym) => {
  const today = todayPk();
  const [y, m] = ym.split('-').map(Number);
  const out = [];
  for (let d = new Date(y, m, 0).getDate(); d >= 1; d--) {
    const ymd = `${ym}-${String(d).padStart(2, '0')}`;
    if (ymd <= today) out.push(ymd);
  }
  return out;
};

export const RoleSelect = ({ value, onChange }) => (
  <Field label="Role" id="sr">
    <select id="sr" value={value} onChange={onChange}>
      <option value="all">All roles</option>
      {['regional_manager', 'admin', 'hr', 'instructor'].map((r) => (
        <option key={r} value={r}>
          {ROLE_LABELS[r]}
        </option>
      ))}
    </select>
  </Field>
);

/** Staff attendance from card scans: month (On time / Late / Left early / Absent / Short hours) or one day. */
export default function StaffAttendance({ campuses }) {
  const { user } = useAuth();
  const nav = useNavigate();
  const isSA = user.role === 'super_admin';
  const months = recentMonths();
  const blank = { campus: 'ALL', month: months[0][0], date: '', q: '', role: 'all', status: 'all', page: 1 };
  const [flt, setFlt] = useState(blank);
  const set = (k) => (e) => setFlt({ ...flt, [k]: e.target.value, page: 1, ...(k === 'month' ? { date: '' } : {}), ...(k === 'date' ? { status: 'all' } : {}) });
  const qs = new URLSearchParams({ campus: flt.campus, month: flt.month, q: flt.q, role: flt.role, status: flt.status, page: String(flt.page) });
  if (flt.date) qs.set('date', flt.date);
  const { data, error, loading } = useLoad(() => api(`/api/attendance/staff?${qs}`), [qs.toString()]);
  const rules = useLoad(() => api('/api/settings'), []);
  const r = rules.data?.rules;
  const cname = (c) => campuses.find((x) => x.code === c)?.name || c;
  const multi = isSA && flt.campus === 'ALL';
  const dmF = !!flt.date; // filter choice
  const dm = data ? data.mode === 'day' : dmF; // what the loaded data is
  const open = (id) => nav(`/staff-attendance/${id}?month=${flt.month}${flt.date ? `&date=${flt.date}` : ''}`);

  return (
    <>
      <div className="filters">
        {isSA && (
          <Field label="Campus" id="sc">
            <select id="sc" value={flt.campus} onChange={set('campus')}>
              <option value="ALL">All campuses</option>
              {campuses.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <MonthSelect id="sm" value={flt.month} onChange={set('month')} months={months} />
        <Field label="Date" id="sd">
          <select id="sd" value={flt.date} onChange={set('date')}>
            <option value="">All days</option>
            {daysUpTo(flt.month).map((d) => (
              <option key={d} value={d}>
                {d === todayPk() ? 'Today, ' : ''}
                {dayShort(new Date(`${d}T00:00`).getDay())} {fmtDate(d)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Staff name" id="sq">
          <input id="sq" type="search" value={flt.q} onChange={set('q')} placeholder="Search name" />
        </Field>
        <RoleSelect value={flt.role} onChange={set('role')} />
        <Field label="Status" id="ss">
          <select id="ss" value={flt.status} onChange={set('status')}>
            {(dmF
              ? [['all', 'All'], ['On time', 'On time'], ['Late', 'Late'], ['Left early', 'Left early'], ['Absent', 'Absent'], ['Paid leave', 'Paid leave'], ['Missing check-out', 'Missing check-out']]
              : [['all', 'All'], ['short', 'Has short hours'], ['absent', 'Has absences'], ['missing', 'Has missing check-out']]
            ).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </Field>
        <button className="btn g" type="button" onClick={() => setFlt(blank)}>
          Clear filters
        </button>
      </div>

      {data &&
        (dm ? (
          data.cards.dayStatus === 'Off' || data.cards.dayStatus === 'Holiday' ? (
            <div className="note">{fmtDate(data.date)} is not a working day.</div>
          ) : (
            <div className="cards">
              <Kpi label="On time" v={data.cards.onTime} />
              <Kpi label="Late" v={data.cards.late} color="var(--wa)" />
              <Kpi label="Left early" v={data.cards.early} color="var(--wa)" />
              <Kpi label="Absent" v={data.cards.absent} color="var(--no)" sub={data.cards.paidLeave ? `+ ${data.cards.paidLeave} paid leave` : ''} />
            </div>
          )
        ) : (
          <div className="cards">
            <Kpi label="Staff" v={data.cards.staff} />
            <Kpi label="Late days" v={data.cards.lateDays} color="var(--wa)" />
            <Kpi label="Left early days" v={data.cards.earlyDays} color="var(--wa)" />
            <Kpi label="Short hours" v={hm(data.cards.shortMinutes)} color="var(--no)" sub={`after ${data.cards.paidLeavesAllowed} paid leave each${data.cards.missingOutDays ? ` · ${data.cards.missingOutDays} missing check-out` : ''}`} />
          </div>
        ))}

      <Panel title={dm ? `Staff attendance on ${fmtDate(data.date)}` : `Monthly staff attendance · ${monthLong(flt.month)}`} sub={`${multi ? 'All campuses' : isSA ? cname(flt.campus) : cname(user.campus)} · click a name for daily detail`}>
        <ErrorNote error={error} />
        {loading && !data ? (
          <Loading />
        ) : data?.rows.length ? (
          <>
            <div className="scroll">
              <table className="tbl">
                <thead>
                  {dm ? (
                    <tr>
                      <th>Staff</th>
                      {multi && <th>Campus</th>}
                      <th>Check in</th>
                      <th>Check out</th>
                      <th className="c">Short</th>
                      <th>Status</th>
                      <th />
                    </tr>
                  ) : (
                    <tr>
                      <th>Staff</th>
                      {multi && <th>Campus</th>}
                      <th className="c">On time</th>
                      <th className="c">Late</th>
                      <th className="c">Left early</th>
                      <th className="c">Absent</th>
                      <th className="c">Paid leave</th>
                      <th className="c">Short hours</th>
                      <th />
                    </tr>
                  )}
                </thead>
                <tbody>
                  {data.rows.map((x) => (
                    <tr key={x.staff.id} className="clk" tabIndex={0} onClick={() => open(x.staff.id)} onKeyDown={(e) => e.key === 'Enter' && open(x.staff.id)}>
                      <td>
                        <b>{x.staff.name}</b>
                        <span className="sub">
                          {x.staff.designation || ROLE_LABELS[x.staff.role]} · ID {x.staff.machineId}
                        </span>
                      </td>
                      {multi && <td>{cname(x.staff.campus)}</td>}
                      {dm ? (
                        <>
                          <td className="nw">{tt(x.day.checkIn)}</td>
                          <td className="nw">{tt(x.day.checkOut)}</td>
                          <td className="c">{x.day.shortMin ? <span style={{ color: 'var(--no)' }}>{hm(x.day.shortMin)}</span> : '—'}</td>
                          <td>
                            <AttPill s={x.day.status} />
                            {x.day.fix && <span className="sub">Corrected</span>}
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="c">{x.onTimeDays}</td>
                          <td className="c">{x.lateDays}</td>
                          <td className="c">{x.earlyDays}</td>
                          <td className="c">
                            {x.absentDays}
                            {x.missingOutDays ? <span className="sub">{x.missingOutDays} no check-out</span> : null}
                          </td>
                          <td className="c">{x.paidLeaveDays}</td>
                          <td className="c">
                            <b style={{ color: x.shortMinutes ? 'var(--no)' : undefined }}>{hm(x.shortMinutes)}</b>
                          </td>
                        </>
                      )}
                      <td className="chev">›</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager total={data.total} page={data.page} per={data.per} onPage={(page) => setFlt({ ...flt, page })} />
          </>
        ) : (
          <Empty title="No staff match these filters." />
        )}
      </Panel>
      {r && (
        <p className="small" style={{ margin: 0 }}>
          Rules from Settings: office {t12(r.officeStart)} to {t12(r.officeEnd)}, {r.graceMinutes} min grace for coming late. Leaving early has no grace. {r.paidLeavesPerMonth} paid leave per month. Short hours = late minutes + early minutes + absent days, after the paid leave. Only one scan in a day shows as Missing check-out and counts as short until HR corrects it.
        </p>
      )}
    </>
  );
}

/** One staff member's month, day by day. HR corrects a day here. back = 'salaries' when opened from Salaries. */
export function StaffAttendanceDetail({ self }) {
  const { id } = useParams();
  const sp = new URLSearchParams(window.location.search);
  const months = recentMonths();
  const [month, setMonth] = useState(sp.get('month') || months[0][0]);
  const [fix, setFix] = useState(null);
  const url = self ? '/api/attendance/me' : `/api/attendance/staff/${id}`;
  const { data, error, loading, reload } = useLoad(() => api(`${url}?month=${month}`), [url, month]);
  const back = sp.get('back') === 'salaries' ? ['/salaries', 'salaries'] : ['/staff-attendance', 'staff attendance'];
  if (loading && !data) return <Loading />;
  if (error) return <ErrorNote error={error} />;
  const s = data.summary;
  const money = s.salary !== undefined;
  return (
    <>
      {!self && (
        <div className="row">
          <Link className="btn g s" to={back[0]}>
            ‹ Back to {back[1]}
          </Link>
        </div>
      )}
      <Panel>
        <div className="st-head">
          <div style={{ flex: 1 }}>
            <h2 style={{ margin: 0 }}>{data.staff.name}</h2>
            <p className="small" style={{ margin: '2px 0 0' }}>
              {data.staff.designation || ROLE_LABELS[data.staff.role]} · machine ID {data.staff.machineId} · office {t12(data.rules.officeStart)} to {t12(data.rules.officeEnd)} · joined {fmtDate(data.staff.joinedOn)}
            </p>
          </div>
          <MonthSelect id="sdm" value={month} onChange={(e) => setMonth(e.target.value)} months={months} />
        </div>
      </Panel>
      <div className="cards">
        <Kpi label="Hours needed" v={hm(s.neededMinutes)} sub={`${s.workingDays} working days × ${hm(s.dayMinutes)}`} />
        <Kpi label="Hours worked" v={hm(s.workedMinutes)} sub={`${s.lateDays} late · ${s.earlyDays} left early · ${s.absentDays} absent`} />
        <Kpi label="Short hours" v={hm(s.shortMinutes)} color={s.shortMinutes ? 'var(--no)' : undefined} sub={`after ${s.paidLeaveDays} paid leave day${s.paidLeaveDays === 1 ? '' : 's'}${s.missingOutDays ? ` · ${s.missingOutDays} missing check-out` : ''}`} />
        {money && <Kpi label="Deduction" v={nm(s.deduction)} color={s.deduction ? 'var(--no)' : undefined} sub={`PKR ${nm(s.hourlyRate)} per hour · payable ${nm(s.payable)}`} />}
      </div>
      {s.missingOutDays > 0 && data.canFix && <div className="note warn">{s.missingOutDays} day{s.missingOutDays > 1 ? 's have' : ' has'} only one scan (no check-out). Correct the check-out time if the person forgot to punch out.</div>}
      <Panel title={`Daily attendance · ${monthLong(month)}`} sub="From card scans. Extra time after office hours is not counted.">
        <StaffDays days={data.days} today={data.today} highlight={sp.get('date')} onFix={!self && data.canFix ? (d) => setFix(d) : null} />
      </Panel>
      {fix && (
        <FixModal
          kind="staff"
          url={`/api/attendance/staff/${id}`}
          day={fix}
          who={data.staff.name}
          onClose={() => setFix(null)}
          onSaved={() => {
            setFix(null);
            reload();
          }}
        />
      )}
    </>
  );
}
