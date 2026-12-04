import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { fmtDate, monthLong, recentMonths, t12, todayPk } from '../constants.js';
import { AttPill, FixModal, MonthSelect, PctBar, StudentDays, dayShort, tt } from '../components/Att.jsx';
import { Avatar, Empty, ErrorNote, Field, Loading, Pager, Panel, useLoad } from '../components/ui.jsx';

const daysUpTo = (ym) => {
  const today = todayPk();
  const [y, m] = ym.split('-').map(Number);
  const last = new Date(y, m, 0).getDate();
  const out = [];
  for (let d = last; d >= 1; d--) {
    const ymd = `${ym}-${String(d).padStart(2, '0')}`;
    if (ymd <= today) out.push(ymd);
  }
  return out;
};

/** Student attendance: month view (P / L / A / %) or one day (in, out, status). From card scans. */
export default function StudentAttendance({ campuses }) {
  const { user } = useAuth();
  const nav = useNavigate();
  const isSA = user.role === 'super_admin';
  const months = recentMonths();
  const blank = { campus: 'ALL', month: months[0][0], date: '', q: '', course: 'all', status: 'all', page: 1 };
  const [flt, setFlt] = useState(blank);
  const set = (k) => (e) => setFlt({ ...flt, [k]: e.target.value, page: 1, ...(k === 'month' ? { date: '' } : {}), ...(k === 'date' ? { status: 'all' } : {}) });
  const qs = new URLSearchParams({ campus: flt.campus, month: flt.month, q: flt.q, course: flt.course, status: flt.status, page: String(flt.page) });
  if (flt.date) qs.set('date', flt.date);
  const { data, error, loading } = useLoad(() => api(`/api/attendance/students?${qs}`), [qs.toString()]);
  const courses = useLoad(() => api('/api/courses'), []);
  const cname = (c) => campuses.find((x) => x.code === c)?.name || c;
  const multi = isSA && flt.campus === 'ALL';
  const dmF = !!flt.date; // filter choice
  const dm = data ? data.mode === 'day' : dmF; // what the loaded data is
  const open = (id) => nav(`/student-attendance/${id}?month=${flt.month}${flt.date ? `&date=${flt.date}` : ''}`);

  return (
    <>
      <div className="note">
        Students scan their card on the machine. Present or Late comes from the first scan of the day (late after class start + grace time). No scan = Absent. {user.role === 'instructor' ? 'Open a student to correct a mistake, with a reason.' : 'Only the Instructor can correct mistakes.'}
      </div>
      <div className="filters">
        {isSA && (
          <Field label="Campus" id="ac">
            <select id="ac" value={flt.campus} onChange={set('campus')}>
              <option value="ALL">All campuses</option>
              {campuses.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <MonthSelect id="am" value={flt.month} onChange={set('month')} months={months} />
        <Field label="Date" id="ad">
          <select id="ad" value={flt.date} onChange={set('date')}>
            <option value="">All days</option>
            {daysUpTo(flt.month).map((d) => (
              <option key={d} value={d}>
                {d === todayPk() ? 'Today, ' : ''}
                {dayShort(new Date(`${d}T00:00`).getDay())} {fmtDate(d)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Course" id="aco">
          <select id="aco" value={flt.course} onChange={set('course')}>
            <option value="all">All courses</option>
            {(courses.data?.courses || []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Name or roll no." id="aq">
          <input id="aq" type="search" value={flt.q} onChange={set('q')} placeholder="Search" />
        </Field>
        <Field label="Status" id="as">
          <select id="as" value={flt.status} onChange={set('status')}>
            {(dmF ? [['all', 'All'], ['Present', 'Present'], ['Late', 'Late'], ['Absent', 'Absent'], ['Leave', 'Leave']] : [['all', 'All'], ['low', 'Below 75%']]).map(([v, l]) => (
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
            <div className="note">{fmtDate(data.date)} is not a class day (institute closed).</div>
          ) : (
            <div className="cards">
              <Kpi label="Present" v={data.cards.present} />
              <Kpi label="Late" v={data.cards.late} color="var(--wa)" />
              <Kpi label="Absent" v={data.cards.absent} color="var(--no)" />
              <Kpi label="Attendance" v={data.cards.percent == null ? '—' : `${data.cards.percent}%`} />
            </div>
          )
        ) : (
          <div className="cards">
            <Kpi label="Students" v={data.cards.students} />
            <Kpi label="Working days" v={data.cards.workingDays ?? '—'} />
            <Kpi label="Average attendance" v={data.cards.average == null ? '—' : `${data.cards.average}%`} />
            <Kpi label="Below 75%" v={data.cards.below75} color="var(--no)" />
          </div>
        ))}

      <Panel title={dm ? `Attendance on ${fmtDate(data.date)}` : `Monthly attendance · ${monthLong(flt.month)}`} sub={`${multi ? 'All campuses' : isSA ? cname(flt.campus) : cname(user.campus)} · click a student for daily detail`}>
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
                      <th>Student</th>
                      {multi && <th>Campus</th>}
                      <th>In time</th>
                      <th>Out time</th>
                      <th>Status</th>
                      <th />
                    </tr>
                  ) : (
                    <tr>
                      <th>Student</th>
                      {multi && <th>Campus</th>}
                      <th className="c">Present</th>
                      <th className="c">Late</th>
                      <th className="c">Absent</th>
                      <th className="c">Leave</th>
                      <th>Attendance</th>
                      <th />
                    </tr>
                  )}
                </thead>
                <tbody>
                  {data.rows.map((r) => (
                    <tr key={r.student.id} className="clk" tabIndex={0} onClick={() => open(r.student.id)} onKeyDown={(e) => e.key === 'Enter' && open(r.student.id)}>
                      <td>
                        <b>{r.student.name}</b>
                        <span className="sub">
                          {r.student.rollNo} · {(r.courses || []).join(', ')}
                        </span>
                      </td>
                      {multi && <td>{cname(r.student.campus)}</td>}
                      {dm ? (
                        <>
                          <td className="nw">{tt(r.day.inTime)}</td>
                          <td className="nw">{tt(r.day.outTime)}</td>
                          <td>
                            <AttPill s={r.day.status} />
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="c">{r.present}</td>
                          <td className="c">{r.late}</td>
                          <td className="c">{r.absent}</td>
                          <td className="c">{r.leave}</td>
                          <td>
                            <PctBar pc={r.percent} />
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
          <Empty title="No students match these filters.">Only students whose admission fee is paid and who have a course running this month are listed.</Empty>
        )}
      </Panel>
    </>
  );
}

export const Kpi = ({ label, v, color, sub }) => (
  <div className="kpi">
    <span>{label}</span>
    <b style={color ? { color } : undefined}>{v}</b>
    {sub && <span className="small">{sub}</span>}
  </div>
);

/** One student's month, day by day. Instructor can correct a day. Also used for the student's own view (self). */
export function StudentAttendanceDetail({ self }) {
  const { id } = useParams();
  const sp = new URLSearchParams(window.location.search);
  const months = recentMonths();
  const [month, setMonth] = useState(sp.get('month') || months[0][0]);
  const [fix, setFix] = useState(null);
  const url = self ? '/api/attendance/me' : `/api/attendance/students/${id}`;
  const { data, error, loading, reload } = useLoad(() => api(`${url}?month=${month}`), [url, month]);
  if (loading && !data) return <Loading />;
  if (error) return <ErrorNote error={error} />;
  const s = data.summary;
  return (
    <>
      {!self && (
        <div className="row">
          <Link className="btn g s" to="/student-attendance">
            ‹ Back to student attendance
          </Link>
        </div>
      )}
      <Panel>
        <div className="st-head">
          <Avatar name={data.student.name} url={data.student.photo} size={48} />
          <div style={{ flex: 1 }}>
            <h2 style={{ margin: 0 }}>{data.student.name}</h2>
            <p className="small" style={{ margin: '2px 0 0' }}>
              {data.student.rollNo} · machine ID {data.student.machineId}
              {data.student.courses.length ? ` · ${data.student.courses.map((c) => `${c.shortName || c.name} ${t12(c.classStart)}–${t12(c.classEnd)}`).join(', ')}` : ' · no course this month'}
            </p>
          </div>
          <MonthSelect id="sdm" value={month} onChange={(e) => setMonth(e.target.value)} months={months} />
        </div>
      </Panel>
      <div className="cards">
        <Kpi label="Present" v={s.present} />
        <Kpi label="Late" v={s.late} color="var(--wa)" sub={s.lateAfter ? `after ${t12(s.lateAfter)}` : ''} />
        <Kpi label="Absent" v={s.absent} color="var(--no)" />
        <Kpi label="Attendance" v={s.percent == null ? '—' : `${s.percent}%`} color={s.percent != null && s.percent < 75 ? 'var(--no)' : undefined} sub={s.leave ? `${s.leave} leave day${s.leave > 1 ? 's' : ''} not counted` : 'Present + Late out of class days'} />
      </div>
      <Panel title={`Daily attendance · ${monthLong(month)}`} sub="From card scans">
        <StudentDays days={data.days} today={data.today} highlight={sp.get('date')} onFix={!self && data.canFix ? (d) => setFix(d) : null} />
      </Panel>
      {fix && (
        <FixModal
          kind="student"
          url={`/api/attendance/students/${id}`}
          day={fix}
          who={data.student.name}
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
