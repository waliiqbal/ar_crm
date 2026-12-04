import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { fmtDate, monthLabel, monthLong, nm, recentMonths, todayPk } from '../constants.js';
import { MonthSelect } from '../components/Att.jsx';
import { Empty, ErrorNote, Field, Loading, Panel, useLoad, useToast } from '../components/ui.jsx';

const C = { income: '#257de0', expense: '#f47230', net: '#00b894' };

/** Change vs last month, coloured by whether the change is good. */
function Change({ now, prev, good = 'up', suffix = '' }) {
  if (!prev) return <span className="dl">—</span>;
  const d = ((now - prev) / Math.abs(prev)) * 100;
  if (Math.abs(d) < 0.05) return <span className="dl">no change{suffix}</span>;
  const up = d >= 0;
  const ok = good === 'up' ? up : !up;
  return (
    <span className={`dl ${Math.abs(d) < 0.05 ? '' : ok ? 'up' : 'down'}`}>
      {up ? '▲' : '▼'} {Math.abs(d).toFixed(1)}%{suffix}
    </span>
  );
}

const short = (v) => (Math.abs(v) >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : Math.abs(v) >= 1e3 ? `${Math.round(v / 1e3)}k` : String(v));

/** Income and expense bars with a net profit line, last 6 months. Hover any mark for the value. */
function TrendChart({ trend, selected }) {
  const box = useRef(null);
  const [w, setW] = useState(700);
  const [tip, setTip] = useState(null);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    if (box.current) ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  const H = 240;
  const small = w < 520;
  const L = small ? 40 : 56;
  const R = 12;
  const T = 14;
  const B = 28;
  const data = trend.map((x) => ({ ...x, net: x.income - x.expense }));
  // Round axis ticks: steps of 1, 2 or 5 × 10^n.
  const rawMax = Math.max(1, ...data.map((x) => Math.max(x.income, x.expense, x.net)));
  const rawMin = Math.min(0, ...data.map((x) => x.net));
  const span = (rawMax - rawMin) / 4;
  const mag = 10 ** Math.floor(Math.log10(span || 1));
  const step = [1, 2, 5, 10].map((k) => k * mag).find((v) => v >= span) || mag * 10;
  const min = Math.floor(rawMin / step) * step;
  const max = Math.ceil((rawMax * 1.05) / step) * step;
  const y = (v) => T + (H - T - B) * (1 - (v - min) / (max - min));
  const cw = (w - L - R) / data.length;
  const bw = Math.max(6, Math.min(26, cw * 0.28));
  const ticks = Math.round((max - min) / step);
  const pts = data.map((x, i) => [L + cw * i + cw / 2, y(x.net)]);
  return (
    <div className="fig" ref={box} onMouseLeave={() => setTip(null)}>
      <svg width="100%" height={H} viewBox={`0 0 ${w} ${H}`} role="img" aria-label="Income, expense and net profit, last 6 months">
        {Array.from({ length: ticks + 1 }, (_, i) => min + step * i).map((v) => (
          <g key={v}>
            <line x1={L} x2={w - R} y1={y(v)} y2={y(v)} className="gl" />
            <text x={L - 8} y={y(v) + 4} textAnchor="end" className="ax">
              {short(Math.round(v))}
            </text>
          </g>
        ))}
        {data.map((x, i) => {
          const cx = L + cw * i + cw / 2;
          const dim = x.month !== selected;
          const bar = (v, xx, color, label) => {
            const top = y(Math.max(v, 0));
            const h = Math.max(0, y(0) - top);
            return <path d={h > 4 ? `M${xx},${y(0)} V${top + 4} q0,-4 4,-4 h${bw - 8} q4,0 4,4 V${y(0)} Z` : `M${xx},${y(0)} v${-h} h${bw} v${h} Z`} fill={color} opacity={dim ? 0.45 : 1} onMouseEnter={() => setTip({ x: cx, y: top, text: `${monthLong(x.month)} · ${label} PKR ${nm(v)}` })} />;
          };
          return (
            <g key={x.month}>
              {bar(x.income, cx - bw - 1, C.income, 'income')}
              {bar(x.expense, cx + 1, C.expense, 'expense')}
              <text x={cx} y={H - 8} textAnchor="middle" className={`ax${x.month === selected ? ' axs' : ''}`}>
                {monthLabel(x.month).split(' ')[0]}
              </text>
            </g>
          );
        })}
        <polyline points={pts.map((p) => p.join(',')).join(' ')} fill="none" stroke={C.net} strokeWidth="2" />
        {pts.map((p, i) => (
          <circle key={data[i].month} cx={p[0]} cy={p[1]} r={data[i].month === selected ? 5 : 4} fill={C.net} stroke="#fff" strokeWidth="2" onMouseEnter={() => setTip({ x: p[0], y: p[1], text: `${monthLong(data[i].month)} · net profit PKR ${nm(data[i].net)}` })} />
        ))}
      </svg>
      {tip && (
        <div className="ctip" style={{ left: Math.min(Math.max(tip.x, 90), w - 90), top: tip.y }}>
          {tip.text}
        </div>
      )}
    </div>
  );
}

/** Income statement (kind=income) or Expense statement (kind=expense). Super Admin only. */
export default function Statement({ campuses, kind }) {
  const months = recentMonths();
  const [month, setMonth] = useState(months[0][0]);
  const [campus, setCampus] = useState('ALL');
  const [asTable, setAsTable] = useState(false);
  const { data, error, loading } = useLoad(() => api(`/api/finance/statement?kind=${kind}&month=${month}&campus=${campus}`), [kind, month, campus]);
  const cname = (c) => campuses.find((x) => x.code === c)?.name || c;
  if (loading && !data) return <Loading />;
  if (error) return <ErrorNote error={error} />;
  const t = data.totals;
  const main = kind === 'income' ? t.income : t.expense;
  const net = t.income - t.expense;
  const pNet = t.prevIncome - t.prevExpense;
  const mg = t.income ? (net / t.income) * 100 : 0;
  const multi = data.campuses.length > 1;
  const vs = ` vs ${monthLabel(data.prevMonth).split(' ')[0]}`;

  const exportCsv = () => {
    const rows = [['Category', ...data.campuses.map(cname), ...(multi ? ['Total'] : []), `Last month`]];
    data.groups.forEach((g) => g.rows.forEach((r) => rows.push([r.category, ...data.campuses.map((c) => r.byCampus[c]), ...(multi ? [r.total] : []), r.prev])));
    rows.push([`Total ${kind}`, ...data.campuses.map((c) => t.byCampus[c][kind]), ...(multi ? [main] : []), kind === 'income' ? t.prevIncome : t.prevExpense]);
    rows.push(['Net profit', ...data.campuses.map((c) => t.byCampus[c].income - t.byCampus[c].expense), ...(multi ? [net] : []), pNet]);
    const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([`﻿${csv}`], { type: 'text/csv' }));
    a.download = `${kind}-statement-${month}${campus === 'ALL' ? '' : `-${campus}`}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <>
      <div className="filters">
        <Field label="Campus" id="fc">
          <select id="fc" value={campus} onChange={(e) => setCampus(e.target.value)}>
            <option value="ALL">All campuses</option>
            {campuses.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        <MonthSelect id="fm" value={month} onChange={(e) => setMonth(e.target.value)} months={months} />
        <button className="btn g" type="button" onClick={exportCsv}>
          Export (Excel CSV)
        </button>
      </div>
      <div className="cards">
        <div className="kpi">
          <span>Income</span>
          <b>{nm(t.income)}</b>
          <Change now={t.income} prev={t.prevIncome} suffix={vs} />
        </div>
        <div className="kpi">
          <span>Expense</span>
          <b>{nm(t.expense)}</b>
          <Change now={t.expense} prev={t.prevExpense} good="down" suffix={vs} />
        </div>
        <div className="kpi">
          <span>Net profit</span>
          <b style={{ color: net < 0 ? 'var(--no)' : undefined }}>{nm(net)}</b>
          <Change now={net} prev={pNet} suffix={vs} />
        </div>
        <div className="kpi">
          <span>Profit margin</span>
          <b>{t.income ? `${mg.toFixed(1)}%` : '—'}</b>
          <span className="dl">PKR, {monthLong(month)}</span>
        </div>
      </div>
      {!data.slipsMade && <div className="note warn">Salary slips for {monthLong(month)} are not made yet, so salaries are not in the expense. HR makes them after the month ends.</div>}
      <Panel
        title="Last 6 months"
        actions={
          <>
            <div className="lgd">
              <span>
                <i style={{ background: C.income }} />
                Income
              </span>
              <span>
                <i style={{ background: C.expense }} />
                Expense
              </span>
              <span>
                <i className="ln" style={{ background: C.net }} />
                Net profit
              </span>
            </div>
            <button className="btn s g" type="button" onClick={() => setAsTable(!asTable)}>
              {asTable ? 'Show chart' : 'Show as table'}
            </button>
          </>
        }
      >
        {asTable ? (
          <div className="scroll">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Month</th>
                  <th className="n">Income</th>
                  <th className="n">Expense</th>
                  <th className="n">Net profit</th>
                </tr>
              </thead>
              <tbody>
                {data.trend.map((x) => (
                  <tr key={x.month}>
                    <td>{monthLong(x.month)}</td>
                    <td className="n">{nm(x.income)}</td>
                    <td className="n">{nm(x.expense)}</td>
                    <td className="n">{nm(x.income - x.expense)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <TrendChart trend={data.trend} selected={month} />
        )}
      </Panel>
      <Panel title={`${kind === 'income' ? 'Income' : 'Expense'} by category · ${monthLong(month)}`} sub={`${multi ? 'Each campus, with total' : cname(data.campuses[0])} · amounts in PKR`}>
        <div className="scroll">
          <table className="tbl fin">
            <thead>
              <tr>
                <th>Category</th>
                {data.campuses.map((c) => (
                  <th key={c} className="n">
                    {cname(c)}
                  </th>
                ))}
                {multi && <th className="n">Total</th>}
                <th className="n">% of {kind}</th>
                <th className="n">{vs.trim()}</th>
              </tr>
            </thead>
            <tbody>
              {data.groups.map((g) => (
                <GroupRows key={g.name} g={g} campuses={data.campuses} multi={multi} main={main} kind={kind} />
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>Total {kind}</td>
                {data.campuses.map((c) => (
                  <td key={c} className="n">
                    {nm(t.byCampus[c][kind])}
                  </td>
                ))}
                {multi && <td className="n">{nm(main)}</td>}
                <td className="n">{main ? '100%' : '—'}</td>
                <td className="n">
                  <Change now={main} prev={kind === 'income' ? t.prevIncome : t.prevExpense} good={kind === 'income' ? 'up' : 'down'} />
                </td>
              </tr>
              <tr className="netr">
                <td>Net profit (income − expense)</td>
                {data.campuses.map((c) => (
                  <td key={c} className="n">
                    {nm(t.byCampus[c].income - t.byCampus[c].expense)}
                  </td>
                ))}
                {multi && <td className="n">{nm(net)}</td>}
                <td className="n">{t.income ? `${mg.toFixed(1)}%` : '—'}</td>
                <td className="n">
                  <Change now={net} prev={pNet} />
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Panel>
      <p className="small" style={{ margin: 0 }}>
        Fee income = vouchers marked Paid in this month (by paid-on date). Salaries = net payable on the month's salary slips. Other income and expenses are entered on the Expenses page.
      </p>
    </>
  );
}

function GroupRows({ g, campuses, multi, main, kind }) {
  const sum = (k) => g.rows.reduce((a, r) => a + (k ? r.byCampus[k] : r.total), 0);
  return (
    <>
      <tr className="grp">
        <td colSpan={campuses.length + (multi ? 4 : 3)}>{g.name}</td>
      </tr>
      {g.rows.map((r) => (
        <tr key={r.category}>
          <td className="ind">{r.category}</td>
          {campuses.map((c) => (
            <td key={c} className="n">
              {nm(r.byCampus[c])}
            </td>
          ))}
          {multi && (
            <td className="n">
              <b>{nm(r.total)}</b>
            </td>
          )}
          <td className="n mute">{main ? `${((r.total / main) * 100).toFixed(1)}%` : '—'}</td>
          <td className="n">
            <Change now={r.total} prev={r.prev} good={kind === 'income' ? 'up' : 'down'} />
          </td>
        </tr>
      ))}
      {g.rows.length > 1 && (
        <tr className="subt">
          <td className="ind">Total {g.name.toLowerCase()}</td>
          {campuses.map((c) => (
            <td key={c} className="n">
              {nm(sum(c))}
            </td>
          ))}
          {multi && <td className="n">{nm(sum())}</td>}
          <td className="n mute">{main ? `${((sum() / main) * 100).toFixed(1)}%` : '—'}</td>
          <td />
        </tr>
      )}
    </>
  );
}

/** Expenses (and other income) typed by Admin, Regional Manager or Super Admin. */
export function Expenses({ campuses }) {
  const { user } = useAuth();
  const toast = useToast();
  const isSA = user.role === 'super_admin';
  const months = recentMonths();
  const [month, setMonth] = useState(months[0][0]);
  const [campus, setCampus] = useState('ALL');
  const cats = useLoad(() => api('/api/finance/categories'), []);
  const { data, error, loading, reload } = useLoad(() => api(`/api/finance/entries?month=${month}&campus=${campus}`), [month, campus]);
  const blank = { kind: 'expense', campus: campuses[0]?.code || '', date: todayPk(), category: 'Rent', description: '', amount: '', method: 'cash' };
  const [f, setF] = useState(blank);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value, ...(k === 'kind' ? { category: e.target.value === 'income' ? cats.data?.income[0] : cats.data?.expense[0] } : {}) });
  const cname = (c) => campuses.find((x) => x.code === c)?.name || c;

  const save = async (e) => {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      await api('/api/finance/entries', { method: 'POST', body: { ...f, campus: isSA ? f.campus || campuses[0]?.code : undefined, amount: Number(f.amount) } });
      toast(`${f.kind === 'income' ? 'Income' : 'Expense'} saved.`);
      setF({ ...blank, kind: f.kind, category: f.category, campus: f.campus });
      reload();
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  };
  const del = async (x) => {
    if (!window.confirm(`Delete ${x.category} ${nm(x.amount)}?`)) return;
    try {
      await api(`/api/finance/entries/${x.id}`, { method: 'DELETE' });
      toast('Deleted.');
      reload();
    } catch (e) {
      toast(e.message, 'no');
    }
  };
  const canDelete = (x) => isSA || (x.by === user.name && x.date.slice(0, 7) === todayPk().slice(0, 7));

  return (
    <>
      <div className="note">Record every bill the campus pays (rent, electricity, stationery…) and any other income. Fee income comes from Paid vouchers and salaries from salary slips by themselves, so do not enter those here.</div>
      <form className="panel" onSubmit={save}>
        <div className="ph">
          <h2>Add an entry</h2>
        </div>
        <ErrorNote error={err} />
        <div className="form">
          <Field label="Type" id="xk">
            <select id="xk" value={f.kind} onChange={set('kind')}>
              <option value="expense">Expense</option>
              <option value="income">Other income</option>
            </select>
          </Field>
          {isSA && (
            <Field label="Campus" id="xc">
              <select id="xc" value={f.campus} onChange={set('campus')}>
                {campuses.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Field label="Date" id="xd">
            <input id="xd" type="date" max={todayPk()} value={f.date} onChange={set('date')} required />
          </Field>
          <Field label="Category" id="xg">
            <select id="xg" value={f.category} onChange={set('category')}>
              {(f.kind === 'income' ? cats.data?.income : cats.data?.expense)?.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Amount (PKR)" id="xa">
            <input id="xa" type="number" min="1" step="1" value={f.amount} onChange={set('amount')} required />
          </Field>
          <Field label="Paid / received by" id="xm">
            <select id="xm" value={f.method} onChange={set('method')}>
              <option value="cash">Cash</option>
              <option value="bank">Bank</option>
            </select>
          </Field>
          <Field label="Description (optional)" id="xs" wide>
            <input id="xs" value={f.description} onChange={set('description')} placeholder="e.g. December rent, invoice 2231" maxLength={300} />
          </Field>
        </div>
        <div className="row" style={{ marginTop: 14 }}>
          <button className="btn" type="submit" disabled={busy}>
            {busy ? 'Saving…' : 'Save entry'}
          </button>
        </div>
      </form>
      <div className="filters">
        {isSA && (
          <Field label="Campus" id="xfc">
            <select id="xfc" value={campus} onChange={(e) => setCampus(e.target.value)}>
              <option value="ALL">All campuses</option>
              {campuses.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <MonthSelect id="xfm" value={month} onChange={(e) => setMonth(e.target.value)} months={months} />
      </div>
      <Panel title={`Entries · ${monthLong(month)}`} sub={data ? `Expense ${nm(data.totals.expense)} · other income ${nm(data.totals.income)}` : ''}>
        <ErrorNote error={error} />
        {loading && !data ? (
          <Loading />
        ) : data?.entries.length ? (
          <div className="scroll">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Date</th>
                  {isSA && <th>Campus</th>}
                  <th>Category</th>
                  <th>Description</th>
                  <th className="n">Amount</th>
                  <th>By</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.entries.map((x) => (
                  <tr key={x.id}>
                    <td className="nw">{fmtDate(x.date)}</td>
                    {isSA && <td>{cname(x.campus)}</td>}
                    <td>
                      {x.category}
                      <span className="sub">{x.kind === 'income' ? 'Other income' : 'Expense'} · {x.method === 'bank' ? 'Bank' : 'Cash'}</span>
                    </td>
                    <td>{x.description || '—'}</td>
                    <td className="n" style={{ color: x.kind === 'income' ? 'var(--ok)' : undefined }}>
                      {x.kind === 'income' ? '+ ' : ''}
                      {nm(x.amount)}
                    </td>
                    <td>{x.by}</td>
                    <td>
                      {canDelete(x) && (
                        <button className="btn s g" type="button" onClick={() => del(x)}>
                          Delete
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="No entries this month." />
        )}
      </Panel>
    </>
  );
}
