import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { fmtDate, monthLabel, monthLong, recentMonths } from '../constants.js';
import { AttPill, MonthSelect, PctBar } from '../components/Att.jsx';
import { Empty, ErrorNote, Field, Loading, Panel, useLoad, useToast } from '../components/ui.jsx';
import { Kpi } from './StudentAttendance.jsx';

const batchKey = (b) => `${b.course}|${b.startMonth}`;
const batchName = (b) => `${b.shortName || b.courseName} · batch ${monthLabel(b.startMonth)}`;

/** 0300-1234567 → 923001234567 for a WhatsApp link. */
const waNumber = (p) => {
  const d = String(p || '').replace(/\D/g, '');
  if (!d) return '';
  if (d.startsWith('92')) return d;
  if (d.startsWith('0')) return `92${d.slice(1)}`;
  return d;
};

/** Course batch picker shared by Progress reports and Course plan. */
function useBatches(campus, month) {
  return useLoad(() => (campus ? api(`/api/progress/batches?campus=${campus}&month=${month}`) : Promise.resolve({ batches: [] })), [campus, month]);
}

/** Monthly progress report per course batch. Instructor fills weekly tests, module exam and a remark. */
export default function Progress({ campuses }) {
  const { user } = useAuth();
  const toast = useToast();
  const isSA = user.role === 'super_admin';
  const months = recentMonths();
  const [campus, setCampus] = useState(isSA ? campuses[0]?.code || '' : user.campus);
  const [month, setMonth] = useState(months[0][0]);
  const [batch, setBatch] = useState('');
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (isSA && !campus && campuses[0]) setCampus(campuses[0].code);
  }, [campuses, isSA, campus]);
  const batches = useBatches(campus, month);
  const list = batches.data?.batches || [];
  const cur = list.find((b) => batchKey(b) === batch) || list[0];
  const sheet = useLoad(() => (cur ? api(`/api/progress?campus=${campus}&course=${cur.course}&startMonth=${cur.startMonth}&month=${month}`) : Promise.resolve(null)), [campus, month, cur && batchKey(cur)]);
  useEffect(() => {
    setRows((sheet.data?.rows || []).map((r) => ({ ...r, edit: { weeklyTests: r.report?.weeklyTests ?? '', examName: r.report?.examName || '', examMarks: r.report?.examMarks ?? '', remark: r.report?.remark || '' } })));
  }, [sheet.data]);
  const canEdit = sheet.data?.canEdit;
  const setCell = (i, k) => (e) => setRows(rows.map((r, j) => (j === i ? { ...r, edit: { ...r.edit, [k]: e.target.value } } : r)));

  const save = async () => {
    setBusy(true);
    try {
      const r = await api('/api/progress', { method: 'PUT', body: { campus, course: cur.course, startMonth: cur.startMonth, month, rows: rows.map((x) => ({ student: x.student.id, ...x.edit })) } });
      toast(`Saved for ${r.saved} student${r.saved === 1 ? '' : 's'}. Students, Regional Manager and Super Admin can see it.`);
      sheet.reload();
    } catch (e) {
      toast(e.message, 'no');
    } finally {
      setBusy(false);
    }
  };

  const waText = (r) =>
    encodeURIComponent(
      `AR Aerospace progress report, ${monthLong(month)}\n${r.student.name} (${r.student.rollNo}), ${cur.courseName}\nAttendance: ${r.attendance ?? '—'}%\nWeekly tests: ${r.edit.weeklyTests === '' ? '—' : `${r.edit.weeklyTests}%`}\n${r.edit.examName || 'Module exam'}: ${r.edit.examMarks === '' ? '—' : `${r.edit.examMarks}%`}${r.edit.remark ? `\nTeacher remark: ${r.edit.remark}` : ''}`
    );

  return (
    <>
      <div className="filters">
        {isSA && (
          <Field label="Campus" id="pc">
            <select id="pc" value={campus} onChange={(e) => (setCampus(e.target.value), setBatch(''))}>
              {campuses.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <MonthSelect id="pm" value={month} onChange={(e) => setMonth(e.target.value)} months={months} />
        <Field label="Course batch" id="pb">
          <select id="pb" value={cur ? batchKey(cur) : ''} onChange={(e) => setBatch(e.target.value)} disabled={!list.length}>
            {!list.length && <option value="">No batch runs this month</option>}
            {list.map((b) => (
              <option key={batchKey(b)} value={batchKey(b)}>
                {batchName(b)}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <ErrorNote error={batches.error || sheet.error} />
      {!cur ? (
        batches.loading ? (
          <Loading />
        ) : (
          <Panel>
            <Empty title="No course batch runs in this month.">Batches are set on the Courses page.</Empty>
          </Panel>
        )
      ) : (
        <Panel
          title={`Monthly progress report · ${monthLong(month)}`}
          sub={`${batchName(cur)} · ${rows.length} student${rows.length === 1 ? '' : 's'}`}
          actions={
            canEdit &&
            rows.length > 0 && (
              <button className="btn s" type="button" disabled={busy} onClick={save}>
                {busy ? 'Saving…' : 'Save report'}
              </button>
            )
          }
        >
          {sheet.loading && !sheet.data ? (
            <Loading />
          ) : rows.length ? (
            <div className="scroll">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Attendance</th>
                    <th className="n">Weekly tests %</th>
                    <th>Module exam</th>
                    <th className="n">Exam %</th>
                    <th>Teacher remark</th>
                    <th className="c">Parent</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={r.student.id}>
                      <td style={{ minWidth: 150 }}>
                        <b>{r.student.name}</b>
                        <span className="sub">{r.student.rollNo}</span>
                      </td>
                      <td>
                        <PctBar pc={r.attendance} />
                      </td>
                      {canEdit ? (
                        <>
                          <td className="n">
                            <input aria-label={`Weekly tests for ${r.student.name}`} type="number" min="0" max="100" value={r.edit.weeklyTests} onChange={setCell(i, 'weeklyTests')} style={{ width: 80, textAlign: 'right' }} />
                          </td>
                          <td>
                            <input aria-label={`Module exam name for ${r.student.name}`} value={r.edit.examName} onChange={setCell(i, 'examName')} placeholder="e.g. M3 Electrical" style={{ minWidth: 140 }} />
                          </td>
                          <td className="n">
                            <input aria-label={`Exam marks for ${r.student.name}`} type="number" min="0" max="100" value={r.edit.examMarks} onChange={setCell(i, 'examMarks')} style={{ width: 80, textAlign: 'right' }} />
                          </td>
                          <td>
                            <input aria-label={`Remark for ${r.student.name}`} value={r.edit.remark} onChange={setCell(i, 'remark')} style={{ minWidth: 200, width: '100%' }} />
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="n">{r.report?.weeklyTests ?? '—'}</td>
                          <td>{r.report?.examName || '—'}</td>
                          <td className="n">{r.report?.examMarks ?? '—'}</td>
                          <td>
                            {r.report?.remark || '—'}
                            {r.report && <span className="sub">by {r.report.by}</span>}
                          </td>
                        </>
                      )}
                      <td className="c">
                        {waNumber(r.student.guardianPhone || r.student.phone) ? (
                          <a className="btn s g" href={`https://wa.me/${waNumber(r.student.guardianPhone || r.student.phone)}?text=${waText(r)}`} target="_blank" rel="noreferrer" title={r.student.guardianPhone ? 'Guardian phone' : 'Student phone (no guardian phone)'}>
                            WhatsApp
                          </a>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty title="No active students in this batch." />
          )}
          {canEdit && rows.length > 0 && <p className="small" style={{ margin: '10px 0 0' }}>Leave a row empty to skip it. WhatsApp opens a ready message to the guardian; save the report first.</p>}
        </Panel>
      )}
    </>
  );
}

/** Student portal: my progress. */
export function MyProgress() {
  const { data, error, loading } = useLoad(() => api('/api/progress/me'), []);
  const att = useLoad(() => api('/api/attendance/me'), []);
  if (loading && !data) return <Loading />;
  if (error) return <ErrorNote error={error} />;
  const last = data.reports[0];
  const s = att.data?.summary;
  return (
    <>
      <div className="cards">
        <Kpi label="Attendance" v={s?.percent == null ? '—' : `${s.percent}%`} sub={monthLong(s?.month)} color={s?.percent != null && s.percent < 75 ? 'var(--no)' : undefined} />
        <Kpi label="Weekly tests" v={last?.weeklyTests == null ? '—' : `${last.weeklyTests}%`} sub={last ? `${monthLong(last.month)} average` : 'no report yet'} />
        <Kpi label="Last module exam" v={last?.examMarks == null ? '—' : `${last.examMarks}%`} sub={last?.examName || ''} />
      </div>
      <Panel title="Progress reports" sub="Written by your instructor each month">
        {data.reports.length ? (
          <div className="scroll">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Month</th>
                  <th>Course</th>
                  <th>Attendance</th>
                  <th className="n">Weekly tests</th>
                  <th>Module exam</th>
                  <th>Result</th>
                  <th>Teacher remark</th>
                </tr>
              </thead>
              <tbody>
                {data.reports.map((r) => (
                  <tr key={r.id}>
                    <td className="nw">
                      <b>{monthLong(r.month)}</b>
                    </td>
                    <td>{r.courseName}</td>
                    <td>
                      <PctBar pc={r.attendance} />
                    </td>
                    <td className="n">{r.weeklyTests == null ? '—' : `${r.weeklyTests}%`}</td>
                    <td>
                      {r.examName || '—'}
                      {r.examMarks != null && <span className="sub">{r.examMarks}%</span>}
                    </td>
                    <td>{r.examMarks == null ? '—' : <AttPill s={r.examMarks >= 75 ? 'Pass' : r.examMarks >= 50 ? 'Practise more' : 'Needs help'} />}</td>
                    <td>
                      {r.remark || '—'}
                      <span className="sub">{r.by}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="No progress report yet.">Your instructor adds one each month.</Empty>
        )}
      </Panel>
    </>
  );
}

const PLAN_LABEL = { planned: 'Planned', in_progress: 'In progress', done: 'Done' };

/** Course plan: Instructor adds weekly topics per batch; Regional Manager and Super Admin view by instructor. */
export function CoursePlan({ campuses }) {
  const { user } = useAuth();
  const toast = useToast();
  const isIn = user.role === 'instructor';
  const isSA = user.role === 'super_admin';
  const [campus, setCampus] = useState(isSA ? campuses[0]?.code || '' : user.campus);
  const [instructor, setInstructor] = useState('');
  useEffect(() => {
    if (isSA && !campus && campuses[0]) setCampus(campuses[0].code);
  }, [campuses, isSA, campus]);
  const qs = new URLSearchParams({ campus, instructor });
  const { data, error, loading, reload } = useLoad(() => (campus ? api(`/api/plans?${qs}`) : Promise.resolve(null)), [qs.toString()]);
  const batches = useBatches(isIn ? campus : '', recentMonths()[0][0]);
  const blank = { batch: '', week: '', startsOn: '', topic: '' };
  const [f, setF] = useState(blank);
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const bl = batches.data?.batches || [];

  const add = async (e) => {
    e.preventDefault();
    setErr('');
    const b = bl.find((x) => batchKey(x) === (f.batch || (bl[0] && batchKey(bl[0]))));
    try {
      await api('/api/plans', { method: 'POST', body: { course: b?.course, startMonth: b?.startMonth, week: f.week, startsOn: f.startsOn, topic: f.topic } });
      setF({ ...blank, batch: f.batch });
      toast('Topic added to the plan.');
      reload();
    } catch (e2) {
      setErr(e2.message);
    }
  };
  const setStatus = async (p, status) => {
    try {
      await api(`/api/plans/${p.id}`, { method: 'PATCH', body: { status } });
      reload();
    } catch (e) {
      toast(e.message, 'no');
    }
  };
  const remove = async (p) => {
    if (!window.confirm(`Remove "${p.topic}"?`)) return;
    await api(`/api/plans/${p.id}`, { method: 'DELETE' }).catch((e) => toast(e.message, 'no'));
    reload();
  };

  const plans = data?.plans || [];
  const groups = [...new Set(plans.map((p) => `${p.courseName} · batch ${monthLabel(p.startMonth)}`))];
  const who = data?.instructors?.find((x) => x.id === data.instructor)?.name || user.name;

  return (
    <>
      {!isIn && (
        <div className="filters">
          {isSA && (
            <Field label="Campus" id="cpc">
              <select id="cpc" value={campus} onChange={(e) => (setCampus(e.target.value), setInstructor(''))}>
                {campuses.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Field label="Instructor" id="cpi">
            <select id="cpi" value={data?.instructor || ''} onChange={(e) => setInstructor(e.target.value)} disabled={!data?.instructors?.length}>
              {!data?.instructors?.length && <option value="">No instructors at this campus</option>}
              {(data?.instructors || []).map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </Field>
        </div>
      )}
      <ErrorNote error={error} />
      <div className={isIn ? 'two' : ''}>
        <Panel title={`Course plan: ${who}`} sub={groups.length ? `${plans.length} topic${plans.length === 1 ? '' : 's'}` : ''}>
          {loading && !data ? (
            <Loading />
          ) : plans.length ? (
            groups.map((g) => (
              <div key={g} style={{ marginBottom: 14 }}>
                <span className="lbl">{g}</span>
                <div className="scroll">
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th>Week</th>
                        <th>Starts</th>
                        <th>Topic</th>
                        <th>Status</th>
                        {isIn && <th />}
                      </tr>
                    </thead>
                    <tbody>
                      {plans
                        .filter((p) => `${p.courseName} · batch ${monthLabel(p.startMonth)}` === g)
                        .map((p) => (
                          <tr key={p.id}>
                            <td className="nw">
                              <b>{p.week}</b>
                            </td>
                            <td className="nw">{p.startsOn ? fmtDate(p.startsOn) : '—'}</td>
                            <td>{p.topic}</td>
                            <td>
                              {isIn ? (
                                <select aria-label={`Status of ${p.topic}`} value={p.status} onChange={(e) => setStatus(p, e.target.value)}>
                                  {Object.entries(PLAN_LABEL).map(([v, l]) => (
                                    <option key={v} value={v}>
                                      {l}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <AttPill s={PLAN_LABEL[p.status]} />
                              )}
                            </td>
                            {isIn && (
                              <td>
                                <button className="btn s g" type="button" onClick={() => remove(p)}>
                                  Remove
                                </button>
                              </td>
                            )}
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))
          ) : (
            <Empty title="No topics yet.">{isIn ? 'Add the first topic with the form.' : 'The instructor has not added a plan yet.'}</Empty>
          )}
        </Panel>
        {isIn && (
          <form className="panel" onSubmit={add}>
            <div className="ph">
              <h2>Add topic</h2>
            </div>
            <ErrorNote error={err} />
            <div className="form" style={{ gridTemplateColumns: '1fr' }}>
              <Field label="Course batch" id="qb">
                <select id="qb" value={f.batch} onChange={set('batch')} disabled={!bl.length}>
                  {!bl.length && <option value="">No batch runs this month</option>}
                  {bl.map((b) => (
                    <option key={batchKey(b)} value={batchKey(b)}>
                      {batchName(b)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Week" id="qw">
                <input id="qw" value={f.week} onChange={set('week')} placeholder="Week 6" required />
              </Field>
              <Field label="Starts" id="qs">
                <input id="qs" type="date" value={f.startsOn} onChange={set('startsOn')} />
              </Field>
              <Field label="Topic" id="qt">
                <input id="qt" value={f.topic} onChange={set('topic')} placeholder="M5 Digital techniques: logic gates" required />
              </Field>
            </div>
            <div className="row">
              <button className="btn" type="submit" disabled={!bl.length}>
                Add to plan
              </button>
            </div>
          </form>
        )}
      </div>
    </>
  );
}
