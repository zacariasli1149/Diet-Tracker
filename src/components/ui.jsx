import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { kcalOf, r0, r1 } from '../lib/util';

export function Modal({ title, onClose, children, footer }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-label={title}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="關閉">
            ✕
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }) {
  const [toast, setToast] = useState(null);
  const timer = useRef();
  const show = useCallback((msg, action) => {
    clearTimeout(timer.current);
    setToast({ msg, action, key: Date.now() });
    timer.current = setTimeout(() => setToast(null), action ? 6000 : 2500);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {toast && (
        <div className="toast" key={toast.key}>
          <span>{toast.msg}</span>
          {toast.action && (
            <button
              onClick={() => {
                toast.action.fn();
                setToast(null);
              }}
            >
              {toast.action.label}
            </button>
          )}
        </div>
      )}
    </ToastCtx.Provider>
  );
}

export function MacroChips({ m, compact }) {
  return (
    <span className={'macro-chips' + (compact ? ' compact' : '')}>
      <span className="chip c">碳 {r1(m.c)}</span>
      <span className="chip f">脂 {r1(m.f)}</span>
      <span className="chip p">蛋 {r1(m.p)}</span>
      <span className="chip k">{r0(kcalOf(m))} kcal</span>
    </span>
  );
}

export function NumField({ label, value, onChange, suffix, step = 'any', autoFocus }) {
  return (
    <label className="field">
      <span>{label}</span>
      <div className="num-wrap">
        <input
          type="number"
          inputMode="decimal"
          step={step}
          min="0"
          value={value}
          autoFocus={autoFocus}
          onFocus={(e) => e.target.select()}
          onChange={(e) => onChange(e.target.value)}
        />
        {suffix && <em>{suffix}</em>}
      </div>
    </label>
  );
}

export function TextField({ label, value, onChange, placeholder, autoFocus }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input value={value} placeholder={placeholder} autoFocus={autoFocus} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}
