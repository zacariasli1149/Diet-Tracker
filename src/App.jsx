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

function SyncBadge({ st }) {
  if (!st.authReady) return <span className="badge">載入中…</span>;
  if (st.mode === 'cloud') return <span className="badge ok">{st.pending ? '⏳ 同步中' : '☁️ 已同步'}</span>;
  return <span className="badge warn">📱 本機模式</span>;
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
    if (!st.authReady || backedUp.current) return;
    const t = setTimeout(() => {
      backedUp.current = true;
      maybeAutoBackup();
    }, 3000);
    return () => clearTimeout(t);
  }, [st.authReady, st.mode]);

  const Current = TABS.find((t) => t.id === tab)?.C || Today;
  return (
    <ToastProvider>
      <header className="top">
        <h1>{TABS.find((t) => t.id === tab)?.label}</h1>
        <SyncBadge st={st} />
      </header>
      <main>
        <Current />
      </main>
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
