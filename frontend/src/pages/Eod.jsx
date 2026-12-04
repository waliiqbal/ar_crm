import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { DAY_NAMES, ROLE_LABELS, fmtDate, fmtTime, todayPk } from '../constants.js';
import { Avatar, Empty, ErrorNote, Field, Loading, Panel, Pill, useLoad, useToast } from '../components/ui.jsx';
import { Kpi } from './StudentAttendance.jsx';

const LIST_KEY = 'arcrm.eodList';
const dayName = (ymd) => DAY_NAMES[new Date(`${ymd}T00:00`).getDay()];
const missingText = { absent: 'Absent, no report', today: 'Not sent yet', not_sent: 'Not sent', not_expected: 'No report expected this day' };

export function eodStatus(row, role) {
  if (!row.sent) return 'Missing';
  const box = role === 'regional_manager' ? row.report.rmReview : row.report.saReview;
  return box?.done ? 'Reviewed' : 'Not reviewed';
}
const TONE = { Missing: 'no', Reviewed: 'ok', 'Not reviewed': 'wa', Sent: 'ok' };

const lastDays = (n) => {
  const out = [];
  const d = new Date(`${todayPk()}T00:00`);
  for (let i = 0; i < n; i++) {
    out.push(d.toLocaleDateString('en-CA'));
    d.setDate(d.getDate() - 1);
  }
  return out;
};

/** EOD reports (Super Admin, Regional Manager): who sent, who is missing, review status. */
export default function EodList({ campuses }) {
  const { user } = useAuth();
  const nav = useNavigate();
  const isSA = user.role === 'super_admin';
  const blank = { campus: 'ALL', role: 'all', date: todayPk(), status: 'all' };
  const [flt, setFlt] = useState(blank);
  const set = (k) => (e) => setFlt({ ...flt, [k]: e.target.value });
  const qs = new URLSearchParams(flt);
  const { data, error, loading } = useLoad(() => api(`/api/eod?${qs}`), [qs.toString()]);
  const cname = (c) => campuses.find((x) => x.code === c)?.name || c;
  const many = flt.date === 'last7';
  const open = (r) => {
    try {
      sessionStorage.setItem(LIST_KEY, JSON.stringify(data.rows.map((x) => x.key)));
    } catch {
      /* ignore */
    }
    nav(`/eod/${r.staff.id}/${r.date}`);
  };
  const roles = ['regional_manager', 'admin', 'hr', 'instructor'].filter((r) => isSA || r !== 'regional_manager');

  return (
    <>
      <div className="filters">
        {isSA && (
          <Field label="Campus" id="ec">
            <select id="ec" value={flt.campus} onChange={set('campus')}>
              <option value="ALL">All campuses</option>
              {campuses.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Role" id="er">
          <select id="er" value={flt.role} onChange={set('role')}>
            <option value="all">All roles</option>
            {roles.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Date" id="ed">
          <select id="ed" value={flt.date} onChange={set('date')}>
            {lastDays(14).map((d, i) => (
              <option key={d} value={d}>
                {fmtDate(d)}
                {i === 0 ? ' (today)' : ''}
              </option>
            ))}
            <option value="last7">Last 7 days</option>
          </select>
        </Field>
        <Field label="Status" id="es">
          <select id="es" value={flt.status} onChange={set('status')}>
            <option value="all">All</option>
            <option value="sent">Sent</option>
            <option value="missing">Missing</option>
            <option value="not_reviewed">Not reviewed by me</option>
          </select>
        </Field>
        <button className="btn g" type="button" onClick={() => setFlt(blank)}>
          Clear filters
        </button>
      </div>
      {data && (
        <div className="cards">
          <Kpi label="Reports sent" v={data.cards.sent} />
          <Kpi label="Missing" v={data.cards.missing} color="var(--no)" />
          <Kpi label="Reviewed by me" v={data.cards.reviewed} />
          <Kpi label="Waiting for my review" v={data.cards.waiting} color="var(--wa)" />
        </div>
      )}
      <Panel title="Reports" sub={data ? `${data.rows.length} result${data.rows.length === 1 ? '' : 's'} · click a report to read it in full` : ''}>
        <ErrorNote error={error} />
        {loading && !data ? (
          <Loading />
        ) : data?.rows.length ? (
          <div className="scroll">
            <table className="tbl eodt">
              <thead>
                <tr>
                  {many && <th>Date</th>}
                  <th>Staff</th>
                  {isSA && <th>Campus</th>}
                  <th>Report</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r) => {
                  const st = eodStatus(r, user.role);
                  return (
                    <tr key={r.key} className="clk" tabIndex={0} onClick={() => open(r)} onKeyDown={(e) => e.key === 'Enter' && open(r)}>
                      {many && <td className="nw">{fmtDate(r.date)}</td>}
                      <td className="nw">
                        <b>{r.staff.name}</b>
                        <span className="sub">{ROLE_LABELS[r.staff.role]}</span>
                      </td>
                      {isSA && <td className="nw">{cname(r.staff.campus)}</td>}
                      <td className="rep">
                        {r.sent ? (
                          <>
                            <span className="clamp">{r.report.text}</span>
                            <span className="sub">Sent at {fmtTime(r.report.sentAt)}</span>
                          </>
                        ) : (
                          <span className="small">{missingText[r.missing]}</span>
                        )}
                      </td>
                      <td className="nw">
                        <Pill tone={TONE[st]}>{st}</Pill>
                      </td>
                      <td className="chev">›</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="No reports match these filters.">Try another date or clear the filters.</Empty>
        )}
      </Panel>
    </>
  );
}

function ReviewBox({ title, box, mine, onReview, name }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <div className="rbox">
      <div className="rhead">
        <span>
          <b>{title}</b>
          {box.by && <span className="sub">{box.by}</span>}
        </span>
        <Pill tone={box.done ? 'ok' : 'wa'}>{box.done ? 'Reviewed' : 'Not reviewed'}</Pill>
      </div>
      {box.note && <p className="body rn">{box.note}</p>}
      {mine && !box.done && (
        <form
          className="rev"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            await onReview(note);
            setBusy(false);
          }}
        >
          <Field label={`Note for ${name.split(' ')[0]} (optional)`} id="rvn">
            <textarea id="rvn" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Good work. Please follow up with the 8 leads tomorrow." />
          </Field>
          <div className="row">
            <button className="btn" type="submit" disabled={busy}>
              {busy ? 'Saving…' : 'Mark as reviewed'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

/** One report (or a missing day), review boxes, last 6 working days. */
export function EodDetail() {
  const { userId, date } = useParams();
  const { user } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const { data, error, loading, reload } = useLoad(() => api(`/api/eod/day/${userId}/${date}`), [userId, date]);
  const mineView = userId === user.id;
  let keys = [];
  try {
    keys = JSON.parse(sessionStorage.getItem(LIST_KEY) || '[]');
  } catch {
    keys = [];
  }
  const ix = keys.indexOf(`${userId}|${date}`);
  const go = (k) => {
    const [u, d] = k.split('|');
    nav(`/eod/${u}/${d}`);
  };
  if (loading && !data) return <Loading />;
  if (error) return <ErrorNote error={error} />;
  const review = async (note) => {
    try {
      await api(`/api/eod/${data.report.id}/review`, { method: 'POST', body: { note } });
      toast('Marked as reviewed.');
      reload();
    } catch (e) {
      toast(e.message, 'no');
    }
  };
  const remind = async () => {
    try {
      const r = await api('/api/eod/remind', { method: 'POST', body: { user: userId, date } });
      toast(r.message);
    } catch (e) {
      toast(e.message, 'no');
    }
  };
  const s = data.staff;
  return (
    <>
      <div className="row">
        <Link className="btn g s" to={mineView ? '/my-eod' : '/eod'}>
          ‹ Back to {mineView ? 'my EOD reports' : 'EOD reports'}
        </Link>
        <span className="sp" />
        {!mineView && ix >= 0 && (
          <>
            <span className="small">
              {ix + 1} of {keys.length}
            </span>
            <button className="btn g s" type="button" disabled={ix <= 0} onClick={() => go(keys[ix - 1])}>
              ‹ Previous
            </button>
            <button className="btn g s" type="button" disabled={ix >= keys.length - 1} onClick={() => go(keys[ix + 1])}>
              Next ›
            </button>
          </>
        )}
      </div>
      <div className="two eod-cols">
        <article className="panel">
          <div className="st-head">
            <Avatar name={s.name} size={44} />
            <div style={{ flex: 1 }}>
              <h2 style={{ margin: 0 }}>{s.name}</h2>
              <p className="small" style={{ margin: '2px 0 0' }}>
                {ROLE_LABELS[s.role]}
              </p>
            </div>
            <Pill tone={data.sent ? 'ok' : 'no'}>{data.sent ? 'Sent' : 'Missing'}</Pill>
          </div>
          <dl className="facts" style={{ marginTop: 14 }}>
            <div>
              <dt>Report date</dt>
              <dd>
                {dayName(date)}, {fmtDate(date)}
              </dd>
            </div>
            <div>
              <dt>Sent at</dt>
              <dd>{data.sent ? fmtTime(data.report.sentAt) : '—'}</dd>
            </div>
            <div>
              <dt>Reports to</dt>
              <dd>{data.reportsTo}</dd>
            </div>
          </dl>
          {data.sent ? (
            <>
              <h3 className="eod-h">Work done today</h3>
              <p className="body">{data.report.text}</p>
              <h3 className="eod-h">Review status</h3>
              {data.report.rmReview && <ReviewBox title="Regional Manager" box={data.report.rmReview} mine={data.canReview.rm} onReview={review} name={s.name} />}
              <ReviewBox title="Super Admin" box={data.report.saReview} mine={data.canReview.sa} onReview={review} name={s.name} />
            </>
          ) : (
            <Empty title={data.missing === 'absent' ? 'Missing: absent on this day' : missingText[data.missing]}>
              {data.missing === 'absent' ? `The attendance machine has no check-in for ${s.name} on ${fmtDate(date)}, so no report was expected.` : `${s.name} was present but has not sent the end of day report.`}
            </Empty>
          )}
          {data.canRemind && (
            <div className="row" style={{ justifyContent: 'center' }}>
              <button className="btn s" type="button" onClick={remind}>
                Email a reminder
              </button>
            </div>
          )}
        </article>
        <aside className="panel">
          <div className="ph">
            <div>
              <h2>Last 6 working days</h2>
              <p>{s.name.split(' ')[0]}</p>
            </div>
          </div>
          <ul className="hist">
            {data.history.map((h) => (
              <li key={h.date}>
                <button type="button" className={`hrow${h.date === date ? ' cur' : ''}`} onClick={() => nav(`/eod/${userId}/${h.date}`)}>
                  <span>
                    <b>{fmtDate(h.date)}</b>
                    <span className="sub">
                      {dayName(h.date)}
                      {h.missing === 'absent' ? ' · Absent' : ''}
                    </span>
                  </span>
                  <Pill tone={h.sent ? 'ok' : 'no'}>{h.sent ? 'Sent' : 'Missing'}</Pill>
                </button>
              </li>
            ))}
          </ul>
          <p className="small">
            Sent {data.history.filter((h) => h.sent).length} of {data.history.length} days.
          </p>
        </aside>
      </div>
    </>
  );
}

/** Staff: send today's report (locked after sending) and see recent ones. */
export function MyEod() {
  const { user } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const { data, error, loading, reload } = useLoad(() => api('/api/eod/mine'), []);
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  if (loading && !data) return <Loading />;
  if (error) return <ErrorNote error={error} />;
  const send = async (e) => {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      await api('/api/eod', { method: 'POST', body: { text } });
      toast('Report sent. It is now locked.');
      reload();
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      {data.sentToday ? (
        <div className="note ok">You sent today's report at {fmtTime(data.sentToday.sentAt)}. It is locked and {data.reportsTo} can read it.</div>
      ) : (
        <form className="panel" onSubmit={send}>
          <div className="ph">
            <div>
              <h2>End of day report</h2>
              <p>
                {dayName(data.today)}, {fmtDate(data.today)} · goes to {data.reportsTo}
              </p>
            </div>
          </div>
          <ErrorNote error={err} />
          <Field label="Work done today" id="eodt" hint="What you did, numbers where you can (calls, fees, classes), and anything pending.">
            <textarea id="eodt" rows={6} value={text} onChange={(e) => setText(e.target.value)} maxLength={4000} required />
          </Field>
          <div className="row" style={{ marginTop: 12 }}>
            <button className="btn" type="submit" disabled={busy}>
              {busy ? 'Sending…' : 'Send report'}
            </button>
            <span className="small">After sending you cannot edit it.</span>
          </div>
        </form>
      )}
      <Panel title="My recent reports" sub="Last 14 days">
        <div className="scroll">
          <table className="tbl eodt">
            <thead>
              <tr>
                <th>Date</th>
                <th>Report</th>
                <th>Review</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r) => (
                <tr key={r.key} className="clk" tabIndex={0} onClick={() => nav(`/eod/${user.id}/${r.date}`)} onKeyDown={(e) => e.key === 'Enter' && nav(`/eod/${user.id}/${r.date}`)}>
                  <td className="nw">
                    <b>{fmtDate(r.date)}</b>
                    <span className="sub">{dayName(r.date)}</span>
                  </td>
                  <td className="rep">{r.sent ? <span className="clamp">{r.report.text}</span> : <span className="small">{missingText[r.missing]}</span>}</td>
                  <td className="nw">
                    {r.sent ? (
                      <>
                        {r.report.rmReview && <Pill tone={r.report.rmReview.done ? 'ok' : 'nu'}>RM {r.report.rmReview.done ? '✓' : '—'}</Pill>} <Pill tone={r.report.saReview.done ? 'ok' : 'nu'}>SA {r.report.saReview.done ? '✓' : '—'}</Pill>
                      </>
                    ) : (
                      <Pill tone="no">Missing</Pill>
                    )}
                  </td>
                  <td className="chev">›</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </>
  );
}
