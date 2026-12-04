import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

export function Panel({ title, sub, actions, children, className = '' }) {
  return (
    <section className={`panel ${className}`}>
      {(title || actions) && (
        <div className="ph">
          <div>
            {title && <h2>{title}</h2>}
            {sub && <p>{sub}</p>}
          </div>
          {actions && <div className="row">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function Field({ label, id, hint, error, children, wide }) {
  return (
    <div className={`f${wide ? ' wide' : ''}`}>
      {label && <label htmlFor={id}>{label}</label>}
      {children}
      {hint && !error && <span className="hint">{hint}</span>}
      {error && <span className="ferr">{error}</span>}
    </div>
  );
}

const PILL = {
  Active: 'ok',
  New: 'nu',
  Contacted: 'wa',
  Interested: 'wa',
  'Visit booked': 'wa',
  Admitted: 'ok',
  Lost: 'no',
  'Admission pending': 'wa',
  'Discount needs approval': 'wa',
  'Discount rejected': 'no',
  'Not paid': 'no',
  Paid: 'ok',
  Overdue: 'no',
  Today: 'wa',
  Inactive: 'nu',
  'Must change password': 'wa',
  Online: 'ok',
  'Not seen yet': 'nu',
  Offline: 'wa',
  Matched: 'ok',
  'Unknown ID': 'wa',
};
export const Pill = ({ children, tone }) => <span className={`pill ${tone || PILL[children] || 'nu'}`}>{children}</span>;

export function Empty({ title, children }) {
  return (
    <div className="empty">
      <b>{title}</b>
      {children && <span className="small">{children}</span>}
    </div>
  );
}

export function ErrorNote({ error }) {
  if (!error) return null;
  return (
    <div className="note no" role="alert">
      {error}
    </div>
  );
}

export function Loading() {
  return <div className="loading">Loading…</div>;
}

export function Modal({ title, sub, onClose, children, actions }) {
  const ref = useRef(null);
  useEffect(() => {
    ref.current?.focus();
    const esc = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [onClose]);
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-labelledby="mTitle" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="mbox" tabIndex={-1} ref={ref}>
        <div className="mh">
          <div>
            <h2 id="mTitle">{title}</h2>
            {sub && <p>{sub}</p>}
          </div>
          <button className="btn g s" type="button" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="mbody">{children}</div>
        {actions && <div className="mfoot">{actions}</div>}
      </div>
    </div>
  );
}

const ToastCtx = createContext(() => {});
export function ToastProvider({ children }) {
  const [msg, setMsg] = useState(null);
  const timer = useRef();
  const toast = useCallback((text, tone = 'ok') => {
    setMsg({ text, tone });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setMsg(null), 3500);
  }, []);
  return (
    <ToastCtx.Provider value={toast}>
      {children}
      {msg && (
        <div className={`toast ${msg.tone}`} role="status">
          {msg.text}
        </div>
      )}
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

/** Small data-loading hook: { data, error, loading, reload }. */
export function useLoad(fn, deps) {
  const [state, setState] = useState({ data: null, error: '', loading: true });
  const [n, setN] = useState(0);
  useEffect(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true, error: '' }));
    fn()
      .then((data) => alive && setState({ data, error: '', loading: false }))
      .catch((e) => alive && setState({ data: null, error: e.message, loading: false }));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, n]);
  return { ...state, reload: () => setN((x) => x + 1) };
}

export function Pager({ total, page, per, onPage }) {
  const pages = Math.max(1, Math.ceil(total / per));
  if (pages <= 1) return null;
  return (
    <div className="pager">
      <span className="small">
        {(page - 1) * per + 1}–{Math.min(page * per, total)} of {total}
      </span>
      <span className="sp" />
      <button className="btn s g" type="button" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        ‹ Previous
      </button>
      <span className="small">
        Page {page} of {pages}
      </span>
      <button className="btn s g" type="button" disabled={page >= pages} onClick={() => onPage(page + 1)}>
        Next ›
      </button>
    </div>
  );
}

export function Avatar({ name, url, size = 36 }) {
  const initials = String(name || '?')
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  return url ? <img className="avatar" src={url} alt="" width={size} height={size} style={{ width: size, height: size }} /> : <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.36 }}>{initials}</span>;
}
