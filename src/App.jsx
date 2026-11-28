import { useEffect, useRef, useState } from 'react';
import { useStoreState } from './lib/store';
import { maybeAutoBackup } from './lib/backup';
import { ToastProvider } from './components/ui';
import Today from './views/Today';
import Foods from './views/Foods';
import Workout from './views/Workout';
import Settings from './views/Settings';

const TABS = [
  { id: 'today', label: '今日', icon: '🍽️', C: Today },
  { id: 'foods', label: '食物', icon: '📋', C: Foods },
  { id: 'workout', label: '訓練', icon: '🏋️', C: Workout },
  { id: 'settings', label: '設定', icon: '⚙️', C: Settings },
];

function SyncBadge({ st, onClick }) {
  const s = st.sync;
  if (!s.enabled)
    return (
      <button className="badge warn" onClick={onClick}>
        📱 本機模式
      </button>
    );
  const map = {
    syncing: ['sync-dot spin', '⟳', '同步中'],
    error: ['sync-dot err', '!', '同步失敗'],
    offline: ['sync-dot off', '⏸', '離線中'],
  };
  const [cls, icon, label] = map[s.status] || ['sync-dot ok', '✓', '已同步'];
  return (
    <button className={cls} onClick={onClick} aria-label={label} title={label}>
      <span>{icon}</span>
    </button>
  );
}

export default function App() {
  const [tab, setTab] = useState(() => {
    try {
      return localStorage.getItem('dt:tab') || 'today';
    } catch {
      return 'today';
    }
  });
  const st = useStoreState();
  const backedUp = useRef(false);

  useEffect(() => {
    try {
      localStorage.setItem('dt:tab', tab);
    } catch {
      /* ignore */
    }
  }, [tab]);

  // 資料載入後檢查是否需要每日自動備份（等雲端第一批資料到齊）
  useEffect(() => {
    if (!st.ready || backedUp.current) return;
    const t = setTimeout(() => {
      backedUp.current = true;
      maybeAutoBackup();
    }, 3000);
    return () => clearTimeout(t);
  }, [st.ready]);

  const Current = TABS.find((t) => t.id === tab)?.C || Today;
  return (
    <ToastProvider>
      <header className="top">
        <h1>{TABS.find((t) => t.id === tab)?.label}</h1>
        <SyncBadge st={st} onClick={() => setTab('settings')} />
      </header>
      <main>{st.ready ? <Current /> : <p className="empty">載入中…</p>}</main>
      <nav className="tabs">
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}>
            <span>{t.icon}</span>
            {t.label}
          </button>
        ))}
      </nav>
    </ToastProvider>
  );
}
