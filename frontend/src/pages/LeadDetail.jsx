import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { fmtDate, fmtDateTime, todayPk } from '../constants.js';
import { ErrorNote, Field, Loading, Modal, Panel, Pill, useLoad, useToast } from '../components/ui.jsx';
import { LeadForm, STATUSES, nextCallPill } from './Leads.jsx';

const CLOSED = ['Admitted', 'Lost'];

export default function LeadDetail({ campuses }) {
  const { id } = useParams();
  const { user } = useAuth();
  const canEdit = ['admin', 'super_admin'].includes(user.role);
  const toast = useToast();
  const { data, error, loading, reload } = useLoad(() => api(`/api/leads/${id}`), [id]);
  const [editing, setEditing] = useState(false);
  const [fu, setFu] = useState({ text: '', status: '', nextCall: '' });
  const [fuErr, setFuErr] = useState('');
  const [busy, setBusy] = useState(false);

  if (loading && !data) return <Loading />;
  if (error) return <ErrorNote error={error} />;
  const l = data.lead;
  const open = !CLOSED.includes(l.status);
  const status = fu.status || l.status;
  const cname = campuses.find((c) => c.code === l.campus)?.name || l.campus;

  const saveFollowUp = async (e) => {
    e.preventDefault();
    setFuErr('');
    setBusy(true);
    try {
      await api(`/api/leads/${id}/follow-ups`, { method: 'POST', body: { text: fu.text, status, nextCall: CLOSED.includes(status) ? null : fu.nextCall || null } });
      setFu({ text: '', status: '', nextCall: '' });
      toast('Follow-up saved');
      reload();
    } catch (err) {
      setFuErr(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="row">
        <Link className="btn g s" to="/leads">
          ‹ Back to leads
        </Link>
      </div>
      <Panel
        title={l.name}
        sub={`${cname} campus · added ${fmtDate(l.date)}`}
        actions={
          canEdit && (
            <button className="btn s g" type="button" onClick={() => setEditing(true)}>
              Edit
            </button>
          )
        }
      >
        <dl className="facts">
          <div>
            <dt>Phone</dt>
            <dd>
              <a href={`tel:${l.phone}`}>{l.phone}</a>
            </dd>
          </div>
          <div>
            <dt>Status</dt>
            <dd>
              <Pill>{l.status}</Pill>
            </dd>
          </div>
          <div>
            <dt>Next call</dt>
            <dd>
              {l.nextCall ? fmtDate(l.nextCall) : '—'} {nextCallPill(l)}
            </dd>
          </div>
          <div>
            <dt>Source</dt>
            <dd>{l.source}</dd>
          </div>
          {l.note && (
            <div className="wide">
              <dt>Note</dt>
              <dd>{l.note}</dd>
            </div>
          )}
        </dl>
      </Panel>

      <Panel title="Follow-ups" sub={`${l.followUps.length} entr${l.followUps.length === 1 ? 'y' : 'ies'} · newest first`}>
        {canEdit && open && (
          <form className="fu-form" onSubmit={saveFollowUp}>
            <ErrorNote error={fuErr} />
            <Field label="Add follow-up: what happened on the call?" id="g1" wide>
              <textarea id="g1" required rows={3} maxLength={1000} value={fu.text} onChange={(e) => setFu({ ...fu, text: e.target.value })} placeholder="e.g. Called, father picked up. Will visit on Saturday." />
            </Field>
            <div className="form" style={{ marginTop: 10 }}>
              <Field label="New status" id="g2">
                <select id="g2" value={status} onChange={(e) => setFu({ ...fu, status: e.target.value })}>
                  {STATUSES.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </Field>
              <Field label="Next call" id="g3">
                <input id="g3" type="date" min={todayPk()} disabled={CLOSED.includes(status)} value={CLOSED.includes(status) ? '' : fu.nextCall} onChange={(e) => setFu({ ...fu, nextCall: e.target.value })} />
              </Field>
              <div className="f" style={{ justifyContent: 'flex-end' }}>
                <button className="btn" type="submit" disabled={busy}>
                  {busy ? 'Saving…' : 'Save follow-up'}
                </button>
              </div>
            </div>
          </form>
        )}
        {!open && canEdit && <div className="note" style={{ marginBottom: 12 }}>This lead is {l.status}. To follow up again, change its status with Edit.</div>}
        <ol className="tl">
          {l.followUps.map((x) => (
            <li key={x.id}>
              <div className="tl-h">
                <b>{fmtDateTime(x.at)}</b>
                <span className="small">{x.byName}</span>
                <Pill>{x.status}</Pill>
              </div>
              <p>{x.text}</p>
            </li>
          ))}
        </ol>
      </Panel>

      {editing && (
        <Modal title="Edit lead" onClose={() => setEditing(false)}>
          <LeadForm
            initial={{ ...l, nextCall: l.nextCall || '' }}
            campuses={campuses}
            onCancel={() => setEditing(false)}
            onSaved={() => {
              setEditing(false);
              toast('Lead updated');
              reload();
            }}
          />
        </Modal>
      )}
    </>
  );
}
