import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { ROLE_LABELS, fmtDate, monthLong, nm } from '../constants.js';
import { AttPill, tt } from '../components/Att.jsx';
import { Empty, ErrorNote, Field, Loading, Panel, Pill, useLoad } from '../components/ui.jsx';
import { Kpi } from './StudentAttendance.jsx';

const pc = (v) => (v == null ? '—' : `${v}%`);

/** Dashboard for each staff role. Students land on their profile instead. */
export default function Dashboard({ campuses = [] }) {
  const { user } = useAuth();
  const isSA = user.role === 'super_admin';
  const [campus, setCampus] = useState('ALL');
  const { data, error, loading } = useLoad(() => api(`/api/dashboard?campus=${campus}`), [campus]);
  if (loading && !data) return <Loading />;
  if (error) return <ErrorNote error={error} />;
  const cname = (c) => campuses.find((x) => x.code === c)?.name || c;
  const where = data.campuses.length > 1 ? 'All campuses' : `${cname(data.campuses[0])} campus`;

  return (
    <>
      <div className="row dash-top">
        <p className="small" style={{ margin: 0 }}>
          {where} · {fmtDate(data.today)} · {monthLong(data.month)}
        </p>
        <span className="sp" />
        {isSA && (
          <Field label="Campus" id="dc">
            <select id="dc" value={campus} onChange={(e) => setCampus(e.target.value)}>
              <option value="ALL">All campuses</option>
              {campuses.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
        )}
      </div>
      {data.myEodSent === false && (
        <div className="note warn row">
          <span>You have not sent today's end of day report.</span>
          <Link className="btn s" to="/my-eod">
            Write EOD report
          </Link>
        </div>
      )}
      {isSA && data.pendingDiscounts > 0 && (
        <div className="note warn row">
          <span>
            <b>{data.pendingDiscounts}</b> student discount{data.pendingDiscounts > 1 ? 's wait' : ' waits'} for your approval.
          </span>
          <Link className="btn s" to="/students">
            Open students
          </Link>
        </div>
      )}
      {(data.role === 'super_admin' || data.role === 'regional_manager') && <ManagerDash d={data} cname={cname} />}
      {data.role === 'admin' && <AdminDash d={data} />}
      {data.role === 'hr' && <HrDash d={data} />}
      {data.role === 'instructor' && <InstructorDash d={data} />}
    </>
  );
}

const StudentsTodayKpi = ({ s }) => (
  <Kpi label="Present today" v={s.classDay ? pc(s.percent) : '—'} sub={s.classDay ? `${nm(s.present + s.late)} of ${nm(s.counted)} students${s.notYet ? ` · ${s.notYet} not in yet` : ''}` : 'no class today'} />
);

function ManagerDash({ d, cname }) {
  const nav = useNavigate();
  const sa = d.role === 'super_admin';
  const profit = d.profit ? d.profit.income - d.profit.expense : 0;
  return (
    <>
      <div className="cards">
        <Kpi label="Active students" v={nm(d.students.active)} sub={d.students.below75 ? `${d.students.below75} below 75% this month` : ''} />
        <StudentsTodayKpi s={d.students} />
        <Kpi label="Fees collected" v={nm(d.fees.collected)} color="var(--ok)" sub="this month, cash and bank" />
        <Kpi label="Fees pending" v={nm(d.fees.pending)} color={d.fees.pending ? 'var(--no)' : undefined} sub={`${d.fees.unpaidCount} vouchers not paid`} />
        {sa ? (
          <Kpi label="Profit this month" v={nm(profit)} color={profit < 0 ? 'var(--no)' : undefined} sub={d.profit.slipsMade ? 'income − expense' : 'income − expense (salary slips not made yet)'} />
        ) : (
          <Kpi label="Leads this month" v={d.leads.total} sub={`${d.leads.admitted} admitted · ${d.leads.dueToday} calls due`} />
        )}
      </div>
      {sa ? (
        <div className="dash-sa">
          <Panel title="Campus comparison" sub={`${monthLong(d.month)} · amounts in PKR`} actions={<Link className="btn s g" to="/income">Income sheet</Link>}>
            <div className="scroll">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Campus</th>
                    <th className="n">Students</th>
                    <th className="n">Present today</th>
                    <th className="n">Income</th>
                    <th className="n">Expense</th>
                    <th className="n">Profit</th>
                  </tr>
                </thead>
                <tbody>
                  {d.compare.map((c) => (
                    <tr key={c.campus}>
                      <td>
                        <b>{cname(c.campus)}</b>
                      </td>
                      <td className="n">{c.students}</td>
                      <td className="n">{pc(c.presentToday)}</td>
                      <td className="n">{nm(c.income)}</td>
                      <td className="n">{nm(c.expense)}</td>
                      <td className="n" style={{ color: c.income - c.expense < 0 ? 'var(--no)' : undefined }}>
                        {nm(c.income - c.expense)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
          <Panel title="EOD reports today" actions={<Link className="btn s g" to="/eod">See all</Link>}>
            <table className="tbl">
              <tbody>
                {d.compare.map((c) => {
                  const e = d.eod.byCampus[c.campus] || { sent: 0, expected: 0 };
                  const miss = e.expected - e.sent;
                  return (
                    <tr key={c.campus}>
                      <td>
                        <b>{cname(c.campus)}</b>
                        <span className="sub">
                          {e.sent} of {e.expected} sent
                        </span>
                      </td>
                      <td className="n">{e.expected === 0 ? <Pill>No staff</Pill> : miss ? <Pill tone="no">{`${miss} missing`}</Pill> : <Pill tone="ok">All sent</Pill>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Panel>
        </div>
      ) : (
        <div className="two">
          <Panel title="Staff EOD reports today" actions={<Link className="btn s g" to="/eod">Open</Link>}>
            {d.eod.rows.length ? (
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Role</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {d.eod.rows.map((r) => (
                    <tr key={r.userId} className="clk" tabIndex={0} onClick={() => nav(`/eod/${r.userId}/${r.date}`)} onKeyDown={(e) => e.key === 'Enter' && nav(`/eod/${r.userId}/${r.date}`)}>
                      <td>{r.name}</td>
                      <td>{ROLE_LABELS[r.role]}</td>
                      <td>{r.sent ? <Pill tone="ok">Sent</Pill> : <Pill tone="no">{r.missing === 'absent' ? 'Missing · absent' : 'Missing'}</Pill>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <Empty title="No reports expected today." />
            )}
          </Panel>
          <UnpaidPanel fees={d.fees} />
        </div>
      )}
    </>
  );
}

function UnpaidPanel({ fees }) {
  return (
    <Panel title="Not paid yet" sub="This month's fee and admission fee vouchers" actions={<Link className="btn s g" to="/fees">Fees</Link>}>
      {fees.unpaidList.length ? (
        <table className="tbl">
          <tbody>
            {fees.unpaidList.map((v, i) => (
              <tr key={i}>
                <td>
                  <Link to={`/students/${v.studentId}`}>{v.name}</Link>
                  <span className="sub">
                    {v.rollNo} · {v.type === 'admission' ? 'admission fee' : 'monthly fee'}
                  </span>
                </td>
                <td className="n">{nm(v.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <Empty title="Everything is paid." />
      )}
    </Panel>
  );
}

function AdminDash({ d }) {
  return (
    <>
      <div className="cards">
        <Kpi label="Leads this month" v={d.leads.total} sub={`${d.leads.admitted} admitted`} />
        <Kpi label="Follow-ups due" v={d.leads.dueToday} color={d.leads.dueToday ? 'var(--wa)' : undefined} sub="call these first" />
        <Kpi label="Vouchers not paid" v={d.fees.unpaidCount} color={d.fees.unpaidCount ? 'var(--no)' : undefined} sub={`PKR ${nm(d.fees.pending)}`} />
        <Kpi label="Collected this month" v={nm(d.fees.collected)} color="var(--ok)" sub="cash and bank" />
      </div>
      <div className="two">
        <Panel title="Follow-ups due" actions={<Link className="btn s" to="/leads">Open leads</Link>}>
          {d.leads.dueList.length ? (
            <table className="tbl">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Phone</th>
                  <th>Status</th>
                  <th>Call on</th>
                </tr>
              </thead>
              <tbody>
                {d.leads.dueList.map((l) => (
                  <tr key={l.id}>
                    <td>
                      <Link to={`/leads/${l.id}`}>{l.name}</Link>
                    </td>
                    <td className="nw">{l.phone}</td>
                    <td>
                      <Pill>{l.status}</Pill>
                    </td>
                    <td className="nw">{fmtDate(l.nextCall)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <Empty title="No calls due today." />
          )}
        </Panel>
        <UnpaidPanel fees={d.fees} />
      </div>
    </>
  );
}

function HrDash({ d }) {
  const s = d.staff;
  return (
    <>
      <div className="cards">
        <Kpi label="Staff" v={s.total} />
        <Kpi label="Checked in today" v={s.in} sub={`${s.notIn} not in yet`} />
        <Kpi label="Late today" v={s.late} color={s.late ? 'var(--wa)' : undefined} sub="after the grace time" />
        <Kpi label="Missing check-out" v={s.missingOut} color={s.missingOut ? 'var(--no)' : undefined} sub="this month, to correct" />
      </div>
      <Panel title="Staff today" actions={<Link className="btn s g" to="/staff-attendance">Staff attendance</Link>}>
        <div className="scroll">
          <table className="tbl">
            <thead>
              <tr>
                <th>Name</th>
                <th>Role</th>
                <th>Check in</th>
                <th>Check out</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {s.list.map((x) => (
                <tr key={x.id}>
                  <td>
                    <Link to={`/staff-attendance/${x.id}`}>{x.name}</Link>
                  </td>
                  <td>{ROLE_LABELS[x.role]}</td>
                  <td className="nw">{tt(x.checkIn)}</td>
                  <td className="nw">{tt(x.checkOut)}</td>
                  <td>{x.status && <AttPill s={x.status} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </>
  );
}

function InstructorDash({ d }) {
  const s = d.students;
  return (
    <>
      <div className="cards">
        <StudentsTodayKpi s={s} />
        <Kpi label="Not in class today" v={s.classDay ? s.absent + s.notYet : '—'} color={s.absent ? 'var(--no)' : undefined} />
        <Kpi label="Below 75% this month" v={s.below75} color={s.below75 ? 'var(--no)' : undefined} />
        <Kpi label="Progress reports" v={d.reportsThisMonth} sub="saved by you this month" />
      </div>
      <Panel title="Not in class today" actions={<Link className="btn s g" to="/student-attendance">Student attendance</Link>}>
        {s.absentList.length ? (
          <table className="tbl">
            <tbody>
              {s.absentList.map((x) => (
                <tr key={x.id}>
                  <td>
                    <Link to={`/student-attendance/${x.id}`}>{x.name}</Link>
                    <span className="sub">{x.rollNo}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Empty title={s.classDay ? 'Everyone is in class.' : 'No class today.'} />
        )}
      </Panel>
    </>
  );
}
