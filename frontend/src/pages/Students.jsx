import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { STUDENT_STATUS, fmtDate, recentMonths } from '../constants.js';
import { Avatar, Empty, ErrorNote, Field, Loading, Pager, Panel, Pill, useLoad } from '../components/ui.jsx';

export default function Students({ campuses }) {
  const { user } = useAuth();
  const isSA = user.role === 'super_admin';
  const nav = useNavigate();
  const blank = { campus: 'ALL', q: '', course: 'all', status: 'all', month: '', discount: false, page: 1 };
  const [flt, setFlt] = useState(blank);
  const set = (k) => (e) => setFlt({ ...flt, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value, page: 1 });
  const qs = new URLSearchParams({ campus: flt.campus, q: flt.q, course: flt.course, status: flt.status, month: flt.month, page: String(flt.page), ...(flt.discount ? { discount: 'pending' } : {}) });
  const { data, error, loading } = useLoad(() => api(`/api/students?${qs}`), [qs.toString()]);
  const courses = useLoad(() => api('/api/courses'), []);
  const cname = (code) => campuses.find((c) => c.code === code)?.name || code;
  const multi = isSA && flt.campus === 'ALL';

  return (
    <>
      {isSA && data?.pendingDiscounts > 0 && !flt.discount && (
        <div className="note warn row">
          <span>
            <b>{data.pendingDiscounts}</b> discount{data.pendingDiscounts > 1 ? 's are' : ' is'} waiting for your approval.
          </span>
          <button className="btn s" type="button" onClick={() => setFlt({ ...blank, discount: true })}>
            Show them
          </button>
        </div>
      )}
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
        <Field label="Name, roll no. or phone" id="sq">
          <input id="sq" type="search" value={flt.q} onChange={set('q')} placeholder="Search" />
        </Field>
        <Field label="Course" id="sco">
          <select id="sco" value={flt.course} onChange={set('course')}>
            <option value="all">All courses</option>
            {(courses.data?.courses || []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Admission month" id="sm">
          <select id="sm" value={flt.month} onChange={set('month')}>
            <option value="">All months</option>
            {recentMonths().map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Status" id="ss">
          <select id="ss" value={flt.status} onChange={set('status')}>
            <option value="all">All</option>
            <option value="admission_pending">Admission pending</option>
            <option value="active">Active</option>
          </select>
        </Field>
        <label className="chk" style={{ alignSelf: 'end', paddingBottom: 10 }}>
          <input type="checkbox" checked={flt.discount} onChange={set('discount')} /> Discount waiting approval
        </label>
        <button className="btn g" type="button" onClick={() => setFlt(blank)}>
          Clear filters
        </button>
      </div>

      <Panel
        title="Students"
        sub={data ? `${data.total} student${data.total === 1 ? '' : 's'}` : ''}
        actions={
          ['admin', 'super_admin'].includes(user.role) && (
            <Link className="btn s" to="/admission">
              + New admission
            </Link>
          )
        }
      >
        <ErrorNote error={error} />
        {loading && !data ? (
          <Loading />
        ) : data.students.length ? (
          <>
            <div className="scroll">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Roll no.</th>
                    {multi && <th>Campus</th>}
                    <th>Courses</th>
                    <th>Admission date</th>
                    <th className="c">Status</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {data.students.map((s) => (
                    <tr key={s.id} className="clk" tabIndex={0} onClick={() => nav(`/students/${s.id}`)} onKeyDown={(e) => e.key === 'Enter' && nav(`/students/${s.id}`)}>
                      <td>
                        <span className="who-cell">
                          <Avatar name={s.name} url={s.photoUrl} />
                          <span>
                            <b>{s.name}</b>
                            <span className="sub">{s.phone}</span>
                          </span>
                        </span>
                      </td>
                      <td className="nw">{s.rollNo}</td>
                      {multi && <td>{cname(s.campus)}</td>}
                      <td>{s.courses.length ? s.courses.map((c) => c.shortName || c.name).join(', ') : <span className="small">No course yet</span>}</td>
                      <td className="nw">{fmtDate(s.admissionDate)}</td>
                      <td className="c">
                        <Pill>{STUDENT_STATUS[s.status]}</Pill>
                        {s.discount.status === 'pending' && (
                          <span className="sub">
                            <Pill>Discount needs approval</Pill>
                          </span>
                        )}
                      </td>
                      <td className="chev">›</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager total={data.total} page={data.page} per={data.per} onPage={(page) => setFlt({ ...flt, page })} />
          </>
        ) : (
          <Empty title="No students match these filters." />
        )}
      </Panel>
    </>
  );
}
