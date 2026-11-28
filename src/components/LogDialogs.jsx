import { useMemo, useState } from 'react';
import { put, useDocs, softDelete, restoreDoc, getDoc } from '../lib/store';
import { MEALS, macrosForFood, num, unitLabel, basisLabel, kcalOf, r0 } from '../lib/util';
import { IconStar, IconChevron } from './icons';
import { Modal, Shell, MacroChips, NumField, TextField, useToast, canAutoFocus } from './ui';
import FoodEditor from './FoodEditor';

function MealSelect({ value, onChange }) {
  return (
    <div className="seg small">
      {MEALS.map((m) => (
        <button key={m.id} className={value === m.id ? 'on' : ''} onClick={() => onChange(m.id)}>
          {m.label}
        </button>
      ))}
    </div>
  );
}

export function logFromFood(food, amount, date, meal) {
  const m = macrosForFood(food, amount);
  return {
    date,
    meal,
    foodId: food.id,
    name: food.name,
    amount: num(amount),
    unit: unitLabel(food),
    c: m.c,
    f: m.f,
    p: m.p,
    source: 'food',
  };
}

// 選好食物後輸入份量
function AmountStep({ food, date, meal: meal0, amount0, onBack, onDone }) {
  const [amount, setAmount] = useState(amount0 ?? (food.basis === 'serving' ? 1 : 100));
  const [meal, setMeal] = useState(meal0);
  const m = macrosForFood(food, amount);
  return (
    <div className="amount-step">
      <div className="picked">
        <b>{food.name}</b>
        <small>
          {basisLabel(food)}：<MacroChips m={food} compact />
        </small>
        {food.note && <p className="note">{food.note}</p>}
      </div>
      <NumField label={`吃了多少（${unitLabel(food)}）`} value={amount} onChange={setAmount} suffix={unitLabel(food)} autoFocus />
      <MealSelect value={meal} onChange={setMeal} />
      <div className="preview">
        <MacroChips m={m} />
      </div>
      <div className="row-end">
        {onBack && (
          <button className="btn ghost" onClick={onBack}>
            ← 換食物
          </button>
        )}
        <button className="btn primary" disabled={num(amount) <= 0} onClick={() => onDone(put('logs', logFromFood(food, amount, date, meal)))}>
          加入記錄
        </button>
      </div>
    </div>
  );
}

// 從食物清單選擇
export function PickFoodDialog({ date, meal, onClose, presetFood, presetAmount, embedded }) {
  const toast = useToast();
  const foods = useDocs('foods');
  const logs = useDocs('logs');
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState(presetFood || null);
  const [creating, setCreating] = useState(false);

  const sorted = useMemo(() => {
    const count = {};
    for (const l of logs) if (l.foodId) count[l.foodId] = (count[l.foodId] || 0) + 1;
    const qq = q.trim().toLowerCase();
    return foods
      .filter((f) => !qq || f.name.toLowerCase().includes(qq) || (f.note || '').toLowerCase().includes(qq))
      .sort((a, b) => (b.fav ? 1 : 0) - (a.fav ? 1 : 0) || (count[b.id] || 0) - (count[a.id] || 0) || a.name.localeCompare(b.name, 'zh-Hant'));
  }, [foods, logs, q]);

  const done = (log) => {
    toast(`已加入：${log.name}`, { label: '復原', fn: () => softDelete('logs', log.id) });
    onClose();
  };

  return (
    <>
      <Shell embedded={embedded} title={picked ? '輸入份量' : '從食物清單選擇'} onClose={onClose}>
        {picked ? (
          <AmountStep food={picked} date={date} meal={meal} amount0={presetAmount} onBack={presetFood ? null : () => setPicked(null)} onDone={done} />
        ) : (
          <>
            <div className="search-row">
              <input className="search" placeholder="搜尋食物或筆記…" value={q} onChange={(e) => setQ(e.target.value)} autoFocus={canAutoFocus} />
              <button className="btn" onClick={() => setCreating(true)}>
                ＋ 新食物
              </button>
            </div>
            {sorted.length === 0 && <p className="empty">{foods.length ? '找不到符合的食物' : '食物清單是空的，先新增一個吧！'}</p>}
            <ul className="list">
              {sorted.map((f) => (
                <li key={f.id} onClick={() => setPicked(f)} className="tap">
                  <div>
                    <b>
                      {f.fav && <IconStar filled size={14} className="fav-icon" />}
                      {f.name}
                    </b>
                    <small>
                      {basisLabel(f)} · {r0(kcalOf(f))} kcal
                    </small>
                  </div>
                  <span className="chev">
                    <IconChevron size={18} />
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </Shell>
      {creating && (
        <FoodEditor
          initial={{ name: q }}
          onClose={() => setCreating(false)}
          onSaved={(f) => {
            setCreating(false);
            setPicked(f);
          }}
        />
      )}
    </>
  );
}

// 手動輸入一次性的餐點（直接填總營養素）
export function ManualDialog({ date, meal: meal0, onClose, embedded }) {
  const toast = useToast();
  const [name, setName] = useState('');
  const [c, setC] = useState('');
  const [f, setF] = useState('');
  const [p, setP] = useState('');
  const [meal, setMeal] = useState(meal0);
  const m = { c: num(c), f: num(f), p: num(p) };
  const save = () => {
    if (!name.trim()) return alert('請輸入名稱');
    const log = put('logs', { date, meal, foodId: null, name: name.trim(), amount: null, unit: '', ...m, source: 'manual' });
    toast(`已加入：${log.name}`, { label: '復原', fn: () => softDelete('logs', log.id) });
    onClose();
  };
  return (
    <Shell
      embedded={embedded}
      title="手動輸入"
      onClose={onClose}
      footer={
        <button className="btn primary" onClick={save}>
          加入記錄
        </button>
      }
    >
      <p className="hint">適合外食、一次性的餐點。想重複使用的食物，建議到「食物」頁新增成清單。</p>
      <TextField label="名稱" value={name} onChange={setName} placeholder="例如：便當店雞腿便當" autoFocus />
      <div className="grid3">
        <NumField label="碳水" value={c} onChange={setC} suffix="g" />
        <NumField label="脂肪" value={f} onChange={setF} suffix="g" />
        <NumField label="蛋白質" value={p} onChange={setP} suffix="g" />
      </div>
      <MealSelect value={meal} onChange={setMeal} />
      <div className="preview">
        <MacroChips m={m} />
      </div>
    </Shell>
  );
}

// 編輯已記錄的項目
export function EditLogDialog({ log, onClose }) {
  const toast = useToast();
  const food = log.foodId ? getDoc('foods', log.foodId) : null;
  const linked = food && !food.deletedAt && log.source === 'food';
  const [amount, setAmount] = useState(log.amount ?? '');
  const [name, setName] = useState(log.name);
  const [c, setC] = useState(log.c);
  const [f, setF] = useState(log.f);
  const [p, setP] = useState(log.p);
  const [meal, setMeal] = useState(log.meal);

  // 有連結到食物清單：改份量就自動換算；否則直接改營養素
  const m = linked ? macrosForFood(food, amount) : { c: num(c), f: num(f), p: num(p) };

  const save = () => {
    put('logs', { ...log, name: name.trim() || log.name, meal, amount: linked ? num(amount) : log.amount, ...m });
    toast('已更新');
    onClose();
  };
  const del = () => {
    softDelete('logs', log.id);
    toast(`已刪除：${log.name}`, { label: '復原', fn: () => restoreDoc('logs', log.id) });
    onClose();
  };

  return (
    <Modal
      title="編輯記錄"
      onClose={onClose}
      footer={
        <>
          <button className="btn danger ghost" onClick={del}>
            刪除
          </button>
          <button className="btn primary" onClick={save}>
            儲存
          </button>
        </>
      }
    >
      {log.thumb && <img className="thumb-lg" src={log.thumb} alt="" />}
      <TextField label="名稱" value={name} onChange={setName} />
      {linked ? (
        <NumField label={`份量（${unitLabel(food)}）`} value={amount} onChange={setAmount} suffix={unitLabel(food)} autoFocus />
      ) : (
        <div className="grid3">
          <NumField label="碳水" value={r1s(c)} onChange={setC} suffix="g" />
          <NumField label="脂肪" value={r1s(f)} onChange={setF} suffix="g" />
          <NumField label="蛋白質" value={r1s(p)} onChange={setP} suffix="g" />
        </div>
      )}
      <MealSelect value={meal} onChange={setMeal} />
      <div className="preview">
        <MacroChips m={m} />
      </div>
    </Modal>
  );
}

const r1s = (v) => (typeof v === 'number' ? Math.round(v * 10) / 10 : v);
