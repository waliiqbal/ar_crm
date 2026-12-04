import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { fmtDate, recentMonths, todayPk } from '../constants.js';
import { Empty, ErrorNote, Field, Loading, Modal, Pager, Panel, Pill, useLoad, useToast } from '../components/ui.jsx';

export const SOURCES = ['Walk-in', 'Phone call', 'WhatsApp', 'Facebook', 'Instagram', 'Website', 'Referral', 'Other'];
export const STATUSES = ['New', 'Contacted', 'Interested', 'Visit booked', 'Admitted', 'Lost'];
const CLOSED = ['Admitted', 'Lost'];

export const nextCallPill = (l) => {
  if (!l.nextCall || CLOSED.includes(l.status)) return null;
  const t = todayPk();
  if (l.nextCall < t) return <Pill tone="no">Overdue</Pill>;
  if (l.nextCall === t) return <Pill tone="wa">Today</Pill>;
  return null;
};

export function LeadForm({ initial, campuses, isSA, onSaved, onCancel }) {
  const isEdit = Boolean(initial.id);
  const [f, setF] = useState(initial);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const closed = CLOSED.includes(f.status);
  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const body = { name: f.name, phone: f.phone, source: f.source, status: f.status, nextCall: closed ? null : f.nextCall || null, note: f.note, campus: f.campus };
      const r = isEdit ? await api(`/api/leads/${f.id}`, { method: 'PUT', body }) : await api('/api/leads', { method: 'POST', body });
      onSaved(r.lead);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit}>
      <ErrorNote error={error} />
      <div className="form">
        <Field label="Full name" id="l1">
          <input id="l1" required value={f.name} onChange={set('name')} placeholder="e.g. Zeeshan Haider" />
        </Field>
        <Field label="Phone" id="l2">
          <input id="l2" type="tel" required value={f.phone} onChange={set('phone')} placeholder="03xx-xxxxxxx" />
        </Field>
        {isSA && !isEdit && (
          <Field label="Campus" id="l0">
            <select id="l0" required value={f.campus} onChange={set('campus')}>
              <option value="">Choose campus</option>
              {campuses.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Source" id="l3">
          <select id="l3" value={f.source} onChange={set('source')}>
            {SOURCES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </Field>
        <Field label="Status" id="l4">
          <select id="l4" value={f.status} onChange={set('status')}>
            {STATUSES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </Field>
        <Field label="Next call" id="l5" hint={closed ? 'Not needed for a closed lead.' : ''}>
          <input id="l5" type="date" disabled={closed} value={closed ? '' : f.nextCall || ''} min={isEdit ? undefined : todayPk()} onChange={set('nextCall')} />
        </Field>
        <Field label="Note (optional)" id="l6" wide>
          <input id="l6" value={f.note} onChange={set('note')} maxLength={500} placeholder="e.g. Asked about B1.1 fee, will visit on Saturday" />
        </Field>
      </div>
      <div className="row" style={{ marginTop: 16 }}>
        <button className="btn" type="submit" disabled={busy}>
          {busy ? 'Saving…' : isEdit ? 'Save changes' : 'Save lead'}
        </button>
        <button className="btn g" type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

const blank = { name: '', phone: '', source: 'Walk-in', status: 'New', nextCall: '', note: '', campus: '' };

export default function Leads({ campuses }) {
  const { user } = useAuth();
  const isSA = user.role === 'super_admin';
  const canAdd = ['admin', 'super_admin'].includes(user.role);
  const nav = useNavigate();
  const toast = useToast();
  const [flt, setFlt] = useState({ campus: 'ALL', month: todayPk().slice(0, 7), date: '', status: 'All', source: 'All', q: '', due: false, page: 1 });
  const [adding, setAdding] = useState(false);
  const set = (k) => (e) => setFlt({ ...flt, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value, page: 1 });
  const qs = new URLSearchParams({
    campus: flt.campus,
    month: flt.date ? '' : flt.month,
    date: flt.date,
    status: flt.status,
    source: flt.source,
    q: flt.q,
    page: String(flt.page),
    ...(flt.due ? { due: 'today' } : {}),
  });
  const { data, error, loading, reload } = useLoad(() => api(`/api/leads?${qs}`), [qs.toString()]);
  const cname = (code) => campuses.find((c) => c.code === code)?.name || code;
  const multi = isSA && flt.campus === 'ALL';

  return (
    <>
      <div className="filters">
        {isSA && (
          <Field label="Campus" id="lc">
            <select id="lc" value={flt.campus} onChange={set('campus')}>
              <option value="ALL">All campuses</option>
              {campuses.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Month" id="lm">
          <select id="lm" value={flt.month} disabled={Boolean(flt.date)} onChange={set('month')}>
            <option value="all">All months</option>
            {recentMonths().map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Date" id="ld">
          <input id="ld" type="date" value={flt.date} onChange={set('date')} />
        </Field>
        <Field label="Status" id="ls">
          <select id="ls" value={flt.status} onChange={set('status')}>
            <option value="All">All</option>
            <option value="Pending">Pending (not closed)</option>
            {STATUSES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </Field>
        <Field label="Source" id="lsr">
          <select id="lsr" value={flt.source} onChange={set('source')}>
            <option value="All">All</option>
            {SOURCES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </Field>
        <Field label="Name or phone" id="lq">
          <input id="lq" type="search" value={flt.q} onChange={set('q')} placeholder="Search" />
        </Field>
        <label className="chk" style={{ alignSelf: 'end', paddingBottom: 10 }}>
          <input type="checkbox" checked={flt.due} onChange={set('due')} /> Calls due today
        </label>
        <button className="btn g" type="button" onClick={() => setFlt({ campus: 'ALL', month: todayPk().slice(0, 7), date: '', status: 'All', source: 'All', q: '', due: false, page: 1 })}>
          Clear filters
        </button>
      </div>

      {data && (
        <div className="cards">
          <div className="kpi">
            <span>Leads</span>
            <b>{data.cards.total}</b>
          </div>
          <div className="kpi">
            <span>Pending</span>
            <b style={{ color: 'var(--wa)' }}>{data.cards.pending}</b>
            <span className="small">not admitted or lost yet</span>
          </div>
          <div className="kpi">
            <span>Admitted</span>
            <b style={{ color: 'var(--ok)' }}>{data.cards.admitted}</b>
          </div>
          <div className="kpi">
            <span>Lost</span>
            <b style={{ color: 'var(--no)' }}>{data.cards.lost}</b>
          </div>
        </div>
      )}

      <Panel
        title="Leads"
        sub="Click a lead to see its follow-ups"
        actions={
          canAdd && (
            <button className="btn s" type="button" onClick={() => setAdding(true)}>
              + Add new lead
            </button>
          )
        }
      >
        <ErrorNote error={error} />
        {loading && !data ? (
          <Loading />
        ) : data.leads.length ? (
          <>
            <div className="scroll">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Phone</th>
                    {multi && <th>Campus</th>}
                    <th>Date</th>
                    <th>Source</th>
                    <th>Next call</th>
                    <th className="c">Status</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {data.leads.map((l) => (
                    <tr key={l.id} className="clk" tabIndex={0} onClick={() => nav(`/leads/${l.id}`)} onKeyDown={(e) => e.key === 'Enter' && nav(`/leads/${l.id}`)}>
                      <td>
                        <b>{l.name}</b>
                        {l.note && <span className="sub clamp1">{l.note}</span>}
                      </td>
                      <td className="nw">{l.phone}</td>
                      {multi && <td>{cname(l.campus)}</td>}
                      <td className="nw">{fmtDate(l.date)}</td>
                      <td>{l.source}</td>
                      <td className="nw">
                        {l.nextCall ? fmtDate(l.nextCall) : '—'} {nextCallPill(l)}
                      </td>
                      <td className="c">
                        <Pill>{l.status}</Pill>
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
          <Empty title="No leads match these filters." />
        )}
      </Panel>

      {adding && (
        <Modal title="Add new lead" sub="Call, walk-in or WhatsApp enquiry. Today's date is saved with it." onClose={() => setAdding(false)}>
          <LeadForm
            initial={blank}
            campuses={campuses}
            isSA={isSA}
            onCancel={() => setAdding(false)}
            onSaved={() => {
              setAdding(false);
              toast('Lead saved');
              reload();
            }}
          />
        </Modal>
      )}
    </>
  );
}
