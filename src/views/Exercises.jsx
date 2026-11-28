import { useMemo, useState } from 'react';
import { put, softDelete, restoreDoc, useDocs } from '../lib/store';
import { newId } from '../lib/util';
import { PARTS, partLabel, weightAt, saveLocations, useLocations } from '../lib/workout';
import { IconPin, IconSettings, IconChevron } from '../components/icons';
import { Modal, NumField, TextField, useToast, canAutoFocus } from '../components/ui';

const toNum = (v) => {
  if (v === '' || v == null) return null;
  const n = parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? n : null;
};

// 新增 / 編輯清單中的動作（每個地點各一個重量）
export function ExerciseLibEditor({ item, initial, onClose, onSaved }) {
  const toast = useToast();
  const { list: locs } = useLocations();
  const [name, setName] = useState(item?.name || initial?.name || '');
  const [part, setPart] = useState(item?.part || initial?.part || 'chest');
  const [weights, setWeights] = useState(() => ({ ...(initial?.weights || {}), ...(item?.weights || {}) }));
  const [note, setNote] = useState(item?.note || '');

  const save = () => {
    if (!name.trim()) return alert('請輸入動作名稱');
    const w = {};
    for (const l of locs) {
      const n = toNum(weights[l.id]);
      if (n !== null) w[l.id] = n;
    }
    const saved = put('exercises', { ...item, name: name.trim(), part, weights: w, note: note.trim() });
    toast(item ? '已更新動作' : '已加入動作清單');
    onSaved?.(saved);
    onClose();
  };

  const del = () => {
    softDelete('exercises', item.id);
    toast(`已刪除「${item.name}」`, { label: '復原', fn: () => restoreDoc('exercises', item.id) });
    onClose();
  };

  return (
    <Modal
      title={item ? '編輯動作' : '新增動作到清單'}
      onClose={onClose}
      footer={
        <>
          {item && (
            <button className="btn danger ghost" onClick={del}>
              刪除
            </button>
          )}
          <button className="btn primary" onClick={save}>
            儲存
          </button>
        </>
      }
    >
      <TextField label="動作名稱" value={name} onChange={setName} placeholder="例如：槓鈴臥推" autoFocus={!item} />
      <div className="field">
        <span>部位</span>
        <div className="seg">
          {PARTS.map((p) => (
            <button key={p.id} className={part === p.id ? 'on' : ''} onClick={() => setPart(p.id)}>
              {p.label}
            </button>
          ))}
        </div>
      </div>
      <div className="field">
        <span>各地點的重量</span>
        <div className="grid2">
          {locs.map((l) => (
            <NumField key={l.id} label={l.name} value={weights[l.id] ?? ''} onChange={(v) => setWeights((s) => ({ ...s, [l.id]: v }))} suffix="kg" />
          ))}
        </div>
      </div>
      <TextField label="備註（選填）" value={note} onChange={setNote} placeholder="例如：座椅第 4 格、用 Smith 機" />
    </Modal>
  );
}

// 管理地點（國家）
export function LocationManager({ onClose }) {
  const { list, current } = useLocations();
  const [rows, setRows] = useState(list);
  const save = () => {
    const clean = rows.map((r) => ({ ...r, name: r.name.trim() })).filter((r) => r.name);
    if (!clean.length) return alert('至少要有一個地點');
    saveLocations({ list: clean, current: clean.some((r) => r.id === current) ? current : clean[0].id });
    onClose();
  };
  return (
    <Modal
      title="管理地點"
      onClose={onClose}
      footer={
        <button className="btn primary" onClick={save}>
          儲存
        </button>
      }
    >
      <p className="hint">不同地方的器材重量不一樣，每個動作可以分別記錄各地點的重量。刪除地點不會刪掉已記錄的重量，加回同一個地點就會再出現。</p>
      {rows.map((r, i) => (
        <div key={r.id} className="search-row loc-row">
          <input value={r.name} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
          <button className="btn ghost danger" onClick={() => rows.length > 1 && setRows(rows.filter((_, j) => j !== i))}>
            刪除
          </button>
        </div>
      ))}
      <button className="btn" onClick={() => setRows([...rows, { id: newId().slice(0, 8), name: '' }])}>
        ＋ 新增地點
      </button>
    </Modal>
  );
}

// 地點切換列（訓練頁上方）
export function LocationBar() {
  const { list, current } = useLocations();
  const [manage, setManage] = useState(false);
  return (
    <div className="loc-bar">
      <IconPin size={18} />
      {list.map((l) => (
        <button key={l.id} className={'loc-chip' + (l.id === current ? ' on' : '')} onClick={() => saveLocations({ current: l.id })}>
          {l.name}
        </button>
      ))}
      <button className="icon-btn small" onClick={() => setManage(true)} aria-label="管理地點">
        <IconSettings size={18} />
      </button>
      {manage && <LocationManager onClose={() => setManage(false)} />}
    </div>
  );
}

// 部位分頁 + 搜尋 + 列表（清單頁與「選擇動作」共用）
export function ExerciseBrowser({ onPick, pickMode, newInitial }) {
  const items = useDocs('exercises');
  const { current, currentName } = useLocations();
  const [part, setPart] = useState(() => {
    try {
      return localStorage.getItem('dt:exPart') || 'chest';
    } catch {
      return 'chest';
    }
  });
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState(null); // null | 'new' | item

  const choosePart = (id) => {
    setPart(id);
    try {
      localStorage.setItem('dt:exPart', id);
    } catch {
      /* ignore */
    }
  };

  const counts = useMemo(() => Object.fromEntries(PARTS.map((p) => [p.id, items.filter((i) => i.part === p.id).length])), [items]);
  const shown = useMemo(() => {
    const qq = q.trim().toLowerCase();
    return items
      .filter((i) => (qq ? i.name.toLowerCase().includes(qq) : i.part === part))
      .sort((a, b) => a.name.localeCompare(b.name, 'zh-Hant'));
  }, [items, part, q]);

  return (
    <>
      <div className="search-row">
        <input className="search" placeholder="搜尋所有動作…" value={q} onChange={(e) => setQ(e.target.value)} autoFocus={pickMode && canAutoFocus} />
        <button className="btn" onClick={() => setEditing('new')}>
          ＋ 新動作
        </button>
      </div>
      {!q && (
        <div className="seg">
          {PARTS.map((p) => (
            <button key={p.id} className={part === p.id ? 'on' : ''} onClick={() => choosePart(p.id)}>
              {p.label}
              {counts[p.id] > 0 && <small className="seg-count">{counts[p.id]}</small>}
            </button>
          ))}
        </div>
      )}
      {!shown.length && <p className="empty">{q ? '找不到符合的動作' : `「${partLabel(part)}」還沒有動作，按「＋ 新動作」新增`}</p>}
      <ul className="list">
        {shown.map((i) => {
          const w = weightAt(i, current);
          return (
            <li key={i.id} className="tap" onClick={() => (pickMode ? onPick(i) : setEditing(i))}>
              <div>
                <b>
                  {q && <span className="part-tag">{partLabel(i.part)}</span>}
                  {i.name}
                </b>
                {i.note && <small className="one-line">{i.note}</small>}
              </div>
              <span className={'ex-weight' + (w === null ? ' none' : '')}>{w === null ? `${currentName} 未設定` : `${w} kg`}</span>
              {pickMode && (
                <span className="chev">
                  <IconChevron size={18} />
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {editing && (
        <ExerciseLibEditor
          item={editing === 'new' ? null : editing}
          initial={editing === 'new' ? { part, ...newInitial, name: q || newInitial?.name || '' } : undefined}
          onClose={() => setEditing(null)}
          onSaved={(it) => pickMode && editing === 'new' && onPick(it)}
        />
      )}
    </>
  );
}

// 「動作重量」分頁
export default function Exercises() {
  return (
    <section className="card">
      <ExerciseBrowser />
    </section>
  );
}
