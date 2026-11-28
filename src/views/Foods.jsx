import { useMemo, useState } from 'react';
import { useDocs, put } from '../lib/store';
import { basisLabel } from '../lib/util';
import { MacroChips } from '../components/ui';
import { IconStar } from '../components/icons';
import FoodEditor from '../components/FoodEditor';

export default function Foods() {
  const foods = useDocs('foods');
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState(null); // null | 'new' | food

  const list = useMemo(() => {
    const qq = q.trim().toLowerCase();
    return foods
      .filter((f) => !qq || f.name.toLowerCase().includes(qq) || (f.note || '').toLowerCase().includes(qq))
      .sort((a, b) => (b.fav ? 1 : 0) - (a.fav ? 1 : 0) || a.name.localeCompare(b.name, 'zh-Hant'));
  }, [foods, q]);

  return (
    <div className="page">
      <div className="search-row">
        <input className="search" placeholder={`搜尋 ${foods.length} 種食物…`} value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn primary" onClick={() => setEditing('new')}>
          ＋ 新增
        </button>
      </div>
      {!foods.length && (
        <p className="empty">
          還沒有食物。把常吃的食物、加工食品的營養標示（每 100g）加進來，之後記錄只要輸入公克數就會自動換算。
        </p>
      )}
      <ul className="list card">
        {list.map((f) => (
          <li key={f.id} className="tap" onClick={() => setEditing(f)}>
            <button
              className={'star' + (f.fav ? ' on' : '')}
              onClick={(e) => {
                e.stopPropagation();
                put('foods', { ...f, fav: !f.fav });
              }}
              aria-label="常用"
            >
              <IconStar filled={f.fav} size={20} />
            </button>
            <div>
              <b>{f.name}</b>
              <small>
                {basisLabel(f)} · <MacroChips m={f} compact />
              </small>
              {f.note && <p className="note one-line">{f.note}</p>}
            </div>
          </li>
        ))}
      </ul>
      {editing && <FoodEditor food={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
