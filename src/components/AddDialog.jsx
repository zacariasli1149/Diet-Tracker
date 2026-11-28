import { useState } from 'react';
import { Modal } from './ui';
import { PickFoodDialog, ManualDialog } from './LogDialogs';

const TABS = [
  { id: 'pick', label: '📋 食物清單' },
  { id: 'manual', label: '✏️ 手動輸入' },
];
const KEY = 'dt:addTab';

// 「新增食物」：一個視窗，兩種方式切換
export default function AddDialog({ date, meal, onClose }) {
  const [tab, setTab] = useState(() => {
    try {
      const t = localStorage.getItem(KEY);
      return TABS.some((x) => x.id === t) ? t : 'pick';
    } catch {
      return 'pick';
    }
  });
  const choose = (id) => {
    setTab(id);
    try {
      localStorage.setItem(KEY, id);
    } catch {
      /* ignore */
    }
  };
  const props = { date, meal, onClose, embedded: true };
  return (
    <Modal title="新增食物" onClose={onClose}>
      <div className="seg tabs-sticky">
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => choose(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'pick' && <PickFoodDialog key="pick" {...props} />}
      {tab === 'manual' && <ManualDialog key="manual" {...props} />}
    </Modal>
  );
}
