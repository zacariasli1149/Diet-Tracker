import { useEffect, useRef, useState } from 'react';
import { useStoreState } from './lib/store';
import { maybeAutoBackup } from './lib/backup';
import { ToastProvider } from './components/ui';
import { IconToday, IconFoods, IconWorkout, IconSettings, IconCheck, IconSync, IconAlert, IconOffline, IconDevice } from './components/icons';
import Today from './views/Today';
import Foods from './views/Foods';
import Workout from './views/Workout';
import Settings from './views/Settings';

const TABS = [
  { id: 'today', label: '今日', en: 'Today', Icon: IconToday, C: Today },
  { id: 'foods', label: '食物', en: 'Foods', Icon: IconFoods, C: Foods },
  { id: 'workout', label: '訓練', en: 'Training', Icon: IconWorkout, C: Workout },
  { id: 'settings', label: '設定', en: 'Settings', Icon: IconSettings, C: Settings },
];

function SyncBadge({ st, onClick }) {
  const s = st.sync;
  if (!s.enabled)
    return (
      <button className="badge warn" onClick={onClick}>
        <IconDevice size={14} />
        本機模式
      </button>
    );
  const map = {
    syncing: ['sync-dot spin', IconSync, '同步中'],
    error: ['sync-dot err', IconAlert, '同步失敗'],
    offline: ['sync-dot off', IconOffline, '離線中'],
  };
  const [cls, Icon, label] = map[s.status] || ['sync-dot ok', IconCheck, '已同步'];
  return (
    <button className={cls} onClick={onClick} aria-label={label} title={label}>
      <Icon size={18} />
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

  const cur = TABS.find((t) => t.id === tab) || TABS[0];
  const Current = cur.C;
  return (
    <ToastProvider>
      <header className="top">
        <div className="top-title">
          <h1 className="display">
            {cur.en}
            <small>{cur.label}</small>
          </h1>
          <div className="speed">
            <i />
            <i />
            <i />
          </div>
        </div>
        <SyncBadge st={st} onClick={() => setTab('settings')} />
      </header>
      <main>{st.ready ? <Current /> : <p className="empty">載入中…</p>}</main>
      <nav className="tabs">
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}>
            <t.Icon size={22} />
            {t.label}
          </button>
        ))}
      </nav>
    </ToastProvider>
  );
}
