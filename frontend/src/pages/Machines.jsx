import { useState } from 'react';
import { api, apiBase } from '../api.js';
import { useAuth } from '../auth.jsx';
import { ROLE_LABELS, fmtDateTime, fmtTime, todayPk } from '../constants.js';
import { Empty, ErrorNote, Field, Loading, Modal, Panel, Pill, useLoad, useToast } from '../components/ui.jsx';

const MODES = {
  adms: 'Machine sends by itself (ZKTeco Cloud / ADMS)',
  api: 'Program on a campus computer sends',
  import: 'Admin uploads the export file',
};

function DeviceForm({ campuses, initial, onSaved, onCancel }) {
  const isEdit = Boolean(initial.id);
  const [f, setF] = useState(initial);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const body = { campus: f.campus, name: f.name, mode: f.mode, serialNumber: f.serialNumber || null };
      const r = isEdit ? await api(`/api/devices/${f.id}`, { method: 'PATCH', body }) : await api('/api/devices', { method: 'POST', body });
      onSaved(r.device);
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
        <Field label="Campus" id="d1">
          <select id="d1" required disabled={isEdit} value={f.campus} onChange={set('campus')}>
            <option value="">Choose campus</option>
            {campuses.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Name" id="d2">
          <input id="d2" required value={f.name} onChange={set('name')} placeholder="e.g. Main gate" />
        </Field>
        <Field label="How scans reach the CRM" id="d3" wide>
          <select id="d3" value={f.mode} onChange={set('mode')}>
            {Object.entries(MODES).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Serial number (SN)" id="d4" hint={f.mode === 'adms' ? 'Needed. It is on the sticker on the back, or in the machine menu under System info.' : 'Optional.'}>
          <input id="d4" required={f.mode === 'adms'} value={f.serialNumber || ''} onChange={set('serialNumber')} placeholder="e.g. CQZ7232460999" />
        </Field>
      </div>
      <div className="row" style={{ marginTop: 16 }}>
        <button className="btn" type="submit" disabled={busy}>
          {busy ? 'Saving…' : isEdit ? 'Save' : 'Add machine'}
        </button>
        <button className="btn g" type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function SetupHelp({ device, token, onRotate }) {
  const host = apiBase.replace(/^https?:\/\//, '');
  const [hostname, port] = host.split(':');
  if (device.mode === 'adms')
    return (
      <ol className="steps">
        <li>On the machine open <b>Menu → Comm. → Cloud Server Setting</b> (the name can be "ADMS" on some models).</li>
        <li>
          Server address: <code>{hostname}</code>, port: <code>{port || (apiBase.startsWith('https') ? '443' : '80')}</code>. Turn on <b>Enable domain name</b> if you typed a name, not numbers.
        </li>
        <li>Save and restart the machine. Within a minute "Last seen" on this page changes. Scans then arrive on their own.</li>
        <li>The serial number here must match the machine: <code>{device.serialNumber}</code>.</li>
      </ol>
    );
  if (device.mode === 'api')
    return (
      <>
        <p className="small">The program on the campus computer sends scans to this address with this key. Keep the key secret.</p>
        <dl className="facts">
          <div>
            <dt>Address</dt>
            <dd>
              <code>POST {apiBase}/api/machine/scans</code>
            </dd>
          </div>
          <div>
            <dt>Header</dt>
            <dd className="brk">
              <code>X-Device-Token: {token || '…'}</code>
            </dd>
          </div>
          <div>
            <dt>Body</dt>
            <dd>
              <code>{'{"scans":[{"userId":"9001","time":"2026-12-04 09:02:11"}]}'}</code>
            </dd>
          </div>
        </dl>
        <button className="btn s g" type="button" onClick={onRotate}>
          Make a new key
        </button>
      </>
    );
  return <p className="small">Each day, export the attendance file from the machine (USB) and upload it with "Upload file". CSV and ATTLOG (.dat / .txt) files work.</p>;
}

export default function Machines({ campuses }) {
  const { user } = useAuth();
  const isSA = user.role === 'super_admin';
  const canImport = ['super_admin', 'admin', 'hr'].includes(user.role);
  const toast = useToast();
  const [form, setForm] = useState(null);
  const [setup, setSetup] = useState(null); // { device, token }
  const [importFor, setImportFor] = useState(null);
  const [importRes, setImportRes] = useState(null);
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [date, setDate] = useState(todayPk());
  const [campus, setCampus] = useState('ALL');
  const [onlyUnknown, setOnlyUnknown] = useState(false);
  const devices = useLoad(() => api('/api/devices'), []);
  const scans = useLoad(() => api(`/api/scans?date=${date}&campus=${campus}${onlyUnknown ? '&unknown=true' : ''}&limit=500`), [date, campus, onlyUnknown]);
  const cname = (code) => campuses.find((c) => c.code === code)?.name || code;

  const openSetup = async (d) => {
    let token = null;
    if (isSA && d.mode === 'api') token = (await api(`/api/devices/${d.id}/token`)).token;
    setSetup({ device: d, token });
  };
  const rotate = async () => {
    const r = await api(`/api/devices/${setup.device.id}/rotate-token`, { method: 'POST' });
    setSetup({ ...setup, token: r.token });
    toast('New key made. Update it in the campus computer program.');
  };
  const doImport = async (e) => {
    e.preventDefault();
    if (!file) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const r = await api(`/api/devices/${importFor.id}/import`, { method: 'POST', form: fd });
      setImportRes(r.result);
      scans.reload();
      devices.reload();
    } catch (err) {
      setImportRes({ error: err.message });
    } finally {
      setBusy(false);
    }
  };
  const status = (d) => {
    if (!d.isActive) return 'Inactive';
    if (d.mode === 'import') return d.lastScanAt ? 'Active' : 'Not seen yet';
    if (!d.lastSeenAt) return 'Not seen yet';
    return Date.now() - new Date(d.lastSeenAt).getTime() < 15 * 60 * 1000 ? 'Online' : 'Offline';
  };

  const list = scans.data?.scans || [];

  return (
    <>
      <div className="note">
        Students and staff scan their card on the machine. Each scan comes here with the person's machine ID. Staff IDs are shown in Users. Students will use the number of their roll no. (Phase 2). A scan with an unknown ID is kept and is matched once that person is added.
      </div>
      <Panel
        title="Attendance machines"
        sub="One or more per campus"
        actions={
          isSA && (
            <button className="btn s" type="button" onClick={() => setForm({ campus: '', name: '', mode: 'adms', serialNumber: '' })}>
              + Add machine
            </button>
          )
        }
      >
        <ErrorNote error={devices.error} />
        {devices.loading ? (
          <Loading />
        ) : devices.data.devices.length ? (
          <div className="scroll">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Machine</th>
                  <th>Campus</th>
                  <th>How scans arrive</th>
                  <th>Last seen</th>
                  <th>Last scan</th>
                  <th className="c">Status</th>
                  <th className="c">Actions</th>
                </tr>
              </thead>
              <tbody>
                {devices.data.devices.map((d) => (
                  <tr key={d.id}>
                    <td>
                      <b>{d.name}</b>
                      <span className="sub">{d.serialNumber ? `SN ${d.serialNumber}` : 'No serial number'}</span>
                    </td>
                    <td>{cname(d.campus)}</td>
                    <td>{MODES[d.mode]}</td>
                    <td className="nw">{fmtDateTime(d.lastSeenAt)}</td>
                    <td className="nw">{fmtDateTime(d.lastScanAt)}</td>
                    <td className="c">
                      <Pill>{status(d)}</Pill>
                    </td>
                    <td className="c">
                      <div className="acts">
                        <button className="btn s g" type="button" onClick={() => openSetup(d)}>
                          Setup
                        </button>
                        {canImport && (
                          <button
                            className="btn s g"
                            type="button"
                            onClick={() => {
                              setImportFor(d);
                              setImportRes(null);
                              setFile(null);
                            }}
                          >
                            Upload file
                          </button>
                        )}
                        {isSA && (
                          <button className="btn s g" type="button" onClick={() => setForm(d)}>
                            Edit
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="No machines added yet.">{isSA ? 'Add each campus machine with "+ Add machine".' : 'Super Admin adds the machines.'}</Empty>
        )}
      </Panel>

      <div className="filters">
        {isSA && (
          <Field label="Campus" id="sc">
            <select id="sc" value={campus} onChange={(e) => setCampus(e.target.value)}>
              <option value="ALL">All campuses</option>
              {campuses.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Date" id="sd">
          <input id="sd" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <label className="chk" style={{ alignSelf: 'end', paddingBottom: 10 }}>
          <input type="checkbox" checked={onlyUnknown} onChange={(e) => setOnlyUnknown(e.target.checked)} /> Only unknown IDs
        </label>
        <button
          className="btn g"
          type="button"
          onClick={() => {
            scans.reload();
            devices.reload();
          }}
        >
          Refresh
        </button>
      </div>
      <Panel title="Card scans" sub={`${list.length} scan${list.length === 1 ? '' : 's'} · newest first`}>
        <ErrorNote error={scans.error} />
        {scans.loading ? (
          <Loading />
        ) : list.length ? (
          <div className="scroll">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Person</th>
                  <th className="c">Machine ID</th>
                  {campus === 'ALL' && isSA && <th>Campus</th>}
                  <th>Machine</th>
                  <th className="c">Match</th>
                </tr>
              </thead>
              <tbody>
                {list.map((s) => (
                  <tr key={s.id}>
                    <td className="nw">
                      <b>{fmtTime(s.at)}</b>
                    </td>
                    <td>{s.user ? <>{s.user.name}<span className="sub">{ROLE_LABELS[s.user.role]}</span></> : <span className="small">Not added yet</span>}</td>
                    <td className="c">{s.machineUserId}</td>
                    {campus === 'ALL' && isSA && <td>{cname(s.campus)}</td>}
                    <td>
                      {s.device || '—'}
                      <span className="sub">{s.source === 'import' ? 'uploaded file' : s.source === 'api' ? 'campus computer' : 'machine push'}</span>
                    </td>
                    <td className="c">
                      <Pill>{s.user ? 'Matched' : 'Unknown ID'}</Pill>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="No scans on this date." />
        )}
      </Panel>

      {form && (
        <Modal title={form.id ? `Edit ${form.name}` : 'Add machine'} onClose={() => setForm(null)}>
          <DeviceForm
            campuses={campuses}
            initial={form}
            onCancel={() => setForm(null)}
            onSaved={(d) => {
              setForm(null);
              devices.reload();
              toast(form.id ? 'Machine saved' : 'Machine added. See "Setup" for the next step.');
              if (!form.id) openSetup(d);
            }}
          />
        </Modal>
      )}
      {setup && (
        <Modal title={`Setup: ${setup.device.name}`} sub={`${cname(setup.device.campus)} · ${MODES[setup.device.mode]}`} onClose={() => setSetup(null)}>
          <SetupHelp device={setup.device} token={setup.token} onRotate={rotate} />
        </Modal>
      )}
      {importFor && (
        <Modal title={`Upload file: ${importFor.name}`} sub={cname(importFor.campus)} onClose={() => setImportFor(null)}>
          <form onSubmit={doImport}>
            <Field label="File exported from the machine" id="imf" hint="CSV, or the ATTLOG .dat / .txt file. The same scans uploaded twice are saved once.">
              <input id="imf" type="file" accept=".csv,.txt,.dat,text/csv,text/plain" required onChange={(e) => setFile(e.target.files[0] || null)} />
            </Field>
            <div className="row" style={{ marginTop: 14 }}>
              <button className="btn" type="submit" disabled={busy || !file}>
                {busy ? 'Uploading…' : 'Upload'}
              </button>
            </div>
          </form>
          {importRes &&
            (importRes.error ? (
              <ErrorNote error={importRes.error} />
            ) : (
              <div className="note ok" style={{ marginTop: 14 }}>
                <b>{importRes.saved}</b> new scans saved. {importRes.duplicates} were already here. {importRes.skipped ? `${importRes.skipped} lines could not be read. ` : ''}
                {importRes.unknownIds.length ? `Unknown IDs: ${importRes.unknownIds.slice(0, 15).join(', ')}${importRes.unknownIds.length > 15 ? '…' : ''}` : ''}
              </div>
            ))}
        </Modal>
      )}
    </>
  );
}
