import { useMemo, useState } from 'react';
import { useDocs, useMeta, getDoc } from '../lib/store';
import { DEFAULT_TARGETS, MEALS, addDays, defaultMeal, kcalOf, prettyDate, r0, r1, todayStr } from '../lib/util';
import { MacroChips } from '../components/ui';
import { PickFoodDialog, ManualDialog, EditLogDialog } from '../components/LogDialogs';
import PhotoDialog from '../components/PhotoDialog';

const BARS = [
  { k: 'c', label: '碳水', cls: 'c' },
  { k: 'f', label: '脂肪', cls: 'f' },
  { k: 'p', label: '蛋白質', cls: 'p' },
];

function Summary({ eaten, targets }) {
  const tK = kcalOf(targets);
  const eK = kcalOf(eaten);
  const leftK = tK - eK;
  const pct = tK ? Math.min(100, (eK / tK) * 100) : 0;
  return (
    <section className="card summary">
      <div className="kcal-ring" style={{ '--pct': pct }}>
        <div>
          <b>{r0(Math.abs(leftK))}</b>
          <small>{leftK >= 0 ? '剩餘 kcal' : '超過 kcal'}</small>
        </div>
      </div>
      <div className="kcal-meta">
        <div>
          已吃 <b>{r0(eK)}</b>
        </div>
        <div>
          目標 <b>{r0(tK)}</b>
        </div>
      </div>
      <div className="bars">
        {BARS.map(({ k, label, cls }) => {
          const t = targets[k] || 0;
          const e = eaten[k] || 0;
          const left = t - e;
          return (
            <div key={k} className="bar-row">
              <div className="bar-label">
                <span>{label}</span>
                <span className={left < 0 ? 'over' : ''}>
                  {r1(e)} / {r0(t)}g · {left >= 0 ? `還差 ${r1(left)}g` : `超過 ${r1(-left)}g`}
                </span>
              </div>
              <div className="bar">
                <i className={cls} style={{ width: `${t ? Math.min(100, (e / t) * 100) : 0}%` }} />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export default function Today() {
  const [date, setDate] = useState(todayStr());
  const [dialog, setDialog] = useState(null);
  const logs = useDocs('logs');
  const foods = useDocs('foods');
  const settings = useMeta('settings', { targets: DEFAULT_TARGETS });
  const targets = settings.targets || DEFAULT_TARGETS;

  const dayLogs = useMemo(() => logs.filter((l) => l.date === date).sort((a, b) => a.createdAt - b.createdAt), [logs, date]);
  const eaten = dayLogs.reduce((s, l) => ({ c: s.c + (l.c || 0), f: s.f + (l.f || 0), p: s.p + (l.p || 0) }), { c: 0, f: 0, p: 0 });

  // 快捷：最近 7 天吃過的食物（依次數排序，帶入上次份量）
  const recent = useMemo(() => {
    const since = addDays(date, -7);
    const map = new Map();
    for (const l of logs) {
      if (!l.foodId || l.date < since || l.date > date) continue;
      const food = foods.find((f) => f.id === l.foodId);
      if (!food) continue;
      const r = map.get(l.foodId) || { food, count: 0, last: null };
      r.count++;
      if (!r.last || l.createdAt > r.last.createdAt) r.last = l;
      map.set(l.foodId, r);
    }
    const favs = foods.filter((f) => f.fav && !map.has(f.id)).map((food) => ({ food, count: 0, last: null }));
    return [...map.values()].sort((a, b) => b.count - a.count).concat(favs).slice(0, 16);
  }, [logs, foods, date]);

  const meal = date === todayStr() ? defaultMeal() : 'snack';
  const close = () => setDialog(null);

  return (
    <div className="page">
      <div className="date-nav">
        <button className="icon-btn" onClick={() => setDate(addDays(date, -1))} aria-label="前一天">
          ‹
        </button>
        <button className="date-label" onClick={() => setDate(todayStr())}>
          {prettyDate(date)}
        </button>
        <button className="icon-btn" onClick={() => setDate(addDays(date, 1))} aria-label="後一天">
          ›
        </button>
      </div>

      <Summary eaten={eaten} targets={targets} />

      <div className="actions">
        <button className="btn big" onClick={() => setDialog({ type: 'pick' })}>
          📋 食物清單
        </button>
        <button className="btn big" onClick={() => setDialog({ type: 'photo' })}>
          📷 拍照分析
        </button>
        <button className="btn big" onClick={() => setDialog({ type: 'manual' })}>
          ✏️ 手動輸入
        </button>
      </div>

      {recent.length > 0 && (
        <section className="card">
          <h3>⚡ 快速加入（最近 7 天 / 常用）</h3>
          <div className="quick">
            {recent.map(({ food, last }) => (
              <button key={food.id} className="quick-chip" onClick={() => setDialog({ type: 'pick', food, amount: last?.amount })}>
                {food.fav && '⭐'}
                {food.name}
                {last && (
                  <small>
                    {last.amount}
                    {last.unit}
                  </small>
                )}
              </button>
            ))}
          </div>
        </section>
      )}

      {MEALS.map((m) => {
        const items = dayLogs.filter((l) => l.meal === m.id);
        if (!items.length) return null;
        const sum = items.reduce((s, l) => ({ c: s.c + l.c, f: s.f + l.f, p: s.p + l.p }), { c: 0, f: 0, p: 0 });
        return (
          <section key={m.id} className="card">
            <h3>
              {m.label} <small>{r0(kcalOf(sum))} kcal</small>
            </h3>
            <ul className="list">
              {items.map((l) => (
                <li key={l.id} className="tap" onClick={() => setDialog({ type: 'edit', log: l })}>
                  {l.thumb && <img className="thumb" src={l.thumb} alt="" />}
                  <div>
                    <b>{l.name}</b>
                    <small>
                      {l.amount ? `${l.amount}${l.unit} · ` : ''}
                      <MacroChips m={l} compact />
                    </small>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {!dayLogs.length && <p className="empty">這天還沒有記錄，從上面的按鈕開始吧！</p>}

      {dialog?.type === 'pick' && (
        <PickFoodDialog
          date={date}
          meal={meal}
          presetFood={dialog.food && getDoc('foods', dialog.food.id)}
          presetAmount={dialog.amount}
          onClose={close}
        />
      )}
      {dialog?.type === 'manual' && <ManualDialog date={date} meal={meal} onClose={close} />}
      {dialog?.type === 'photo' && <PhotoDialog date={date} meal={meal} onClose={close} />}
      {dialog?.type === 'edit' && <EditLogDialog log={dialog.log} onClose={close} />}
    </div>
  );
}
