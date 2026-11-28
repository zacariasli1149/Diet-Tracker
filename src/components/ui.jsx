import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { kcalOf, r0, r1 } from '../lib/util';
import { IconClose } from './icons';

// 手機（觸控）上不要自動彈出鍵盤，避免視窗被鍵盤推出畫面
export const canAutoFocus = typeof window !== 'undefined' && !window.matchMedia?.('(pointer: coarse)').matches;

// 依照「實際可見區域」（扣掉鍵盤）定位視窗
function useVisualViewport() {
  const [box, setBox] = useState(null);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => setBox({ top: vv.offsetTop, height: vv.height });
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, []);
  return box;
}

export function Modal({ title, onClose, children, footer }) {
  const box = useVisualViewport();
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  // 視窗開著時鎖住背景捲動
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);
  return (
    <div
      className="modal-backdrop"
      style={box ? { top: box.top, height: box.height, bottom: 'auto' } : undefined}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="modal" role="dialog" aria-label={title}>
        <div className="modal-head">
          <h2 className="display-zh">{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="關閉">
            <IconClose />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

// 可獨立成視窗，也可嵌在「新增食物」視窗的分頁裡
export function Shell({ embedded, title, onClose, footer, children }) {
  if (!embedded)
    return (
      <Modal title={title} onClose={onClose} footer={footer}>
        {children}
      </Modal>
    );
  return (
    <>
      {children}
      {footer && <div className="panel-foot">{footer}</div>}
    </>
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
          autoFocus={canAutoFocus && autoFocus}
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
      <input value={value} placeholder={placeholder} autoFocus={canAutoFocus && autoFocus} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}
