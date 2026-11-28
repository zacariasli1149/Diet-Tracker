import { useMemo, useState } from 'react';
import { put, getAll, getDoc } from '../lib/store';
import { PARTS, guessPart, parseDetail, useLocations } from '../lib/workout';
import { Modal, useToast } from '../components/ui';

const norm = (s) => String(s || '').trim().toLowerCase();

// 找出菜單裡還沒連到動作清單的動作
export function legacyItems(plan) {
  const out = [];
  plan.days?.forEach((d, di) => d.exercises.forEach((e) => !e.exerciseId && out.push({ e, di, dayTitle: d.title })));
  return out;
}

// 一鍵把菜單上的舊動作匯入「動作重量」清單（自動判斷部位，可修改）
export default function ImportLegacy({ plan, onClose }) {
  const toast = useToast();
  const { list: locs, current } = useLocations();
  const [loc, setLoc] = useState(current);

  // 同名動作只建立一次
  const initial = useMemo(() => {
    const lib = getAll('exercises').filter((x) => !x.deletedAt);
    const groups = new Map();
    for (const { e, dayTitle } of legacyItems(plan)) {
      const key = norm(e.name);
      if (!key) continue;
      const parsed = parseDetail(e.detail);
      const weight = e.weight ?? parsed.weight ?? null;
      if (!groups.has(key)) {
        const match = lib.find((x) => norm(x.name) === key);
        const byName = match?.part || guessPart(e.name, e.note, e.detail);
        const part = byName || guessPart(dayTitle);
        groups.set(key, { key, name: e.name.trim(), part, fromDay: !byName && !!part, weight, match, count: 0 });
      }
      const g = groups.get(key);
      g.count++;
      if (g.weight == null && weight != null) g.weight = weight;
    }
    return [...groups.values()];
  }, [plan]);
  const [rows, setRows] = useState(initial);
  const set = (i, patch) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const missing = rows.filter((r) => !r.part).length;

  const run = () => {
    if (missing) return alert(`還有 ${missing} 個動作沒選部位`);
    // 1) 建立 / 補齊清單中的動作
    const idByKey = {};
    const weightByKey = {};
    for (const r of rows) {
      weightByKey[r.key] = r.weight;
      if (r.match) {
        const cur = getDoc('exercises', r.match.id);
        const weights = { ...(cur.weights || {}) };
        if (weights[loc] == null && r.weight != null) weights[loc] = r.weight;
        put('exercises', { ...cur, weights });
        idByKey[r.key] = r.match.id;
      } else {
        const saved = put('exercises', { name: r.name, part: r.part, weights: r.weight != null ? { [loc]: r.weight } : {}, note: '' });
        idByKey[r.key] = saved.id;
      }
    }
    // 2) 菜單動作改成連結清單，組數 / 次數 / 備註從舊文字拆出來
    const days = plan.days.map((d) => ({
      ...d,
      exercises: d.exercises.map((e) => {
        if (e.exerciseId) return e;
        const id = idByKey[norm(e.name)];
        if (!id) return e;
        const p = parseDetail(e.detail);
        const { detail, weight, ...rest } = e;
        const own = weight ?? p.weight ?? null;
        let note = e.note != null ? e.note : p.note || '';
        // 同一個動作在不同天用不同重量：把這天原本的重量留在備註，避免資料不見
        if (own != null && own !== weightByKey[norm(e.name)]) note = [`原重量 ${own}kg`, note].filter(Boolean).join(' · ');
        return {
          ...rest,
          exerciseId: id,
          sets: e.sets ?? p.sets ?? null,
          reps: e.reps ?? p.reps ?? null,
          note,
        };
      }),
    }));
    put('meta', { ...plan, days });
    toast(`已匯入 ${rows.length} 個動作到動作清單`);
    onClose();
  };

  return (
    <Modal
      title="匯入菜單動作"
      onClose={onClose}
      footer={
        <button className="btn primary" onClick={run} disabled={!rows.length}>
          匯入 {rows.length} 個動作
        </button>
      }
    >
      <p className="hint">已依名稱自動判斷部位，判斷錯的點一下修改。同名的動作只會建立一個，菜單裡的組數、次數、備註會保留下來。</p>
      <div className="field">
        <span>這些重量是哪裡的器材？</span>
        <div className="seg small">
          {locs.map((l) => (
            <button key={l.id} className={loc === l.id ? 'on' : ''} onClick={() => setLoc(l.id)}>
              {l.name}
            </button>
          ))}
        </div>
      </div>
      {rows.map((r, i) => (
        <div key={r.key} className={'import-row' + (r.part ? '' : ' need') + (r.fromDay ? ' check' : '')}>
          <div className="import-head">
            <b>{r.name}</b>
            <small>
              {r.weight != null ? `${r.weight} kg` : '無重量'}
              {r.count > 1 && ` · 菜單中 ${r.count} 次`}
              {r.match && ' · 清單已有，直接連結'}
              {!r.part && ' · 請選部位'}
              {r.fromDay && ' · 依當天名稱判斷，請確認'}
            </small>
          </div>
          <div className="seg small part-pick">
            {PARTS.map((p) => (
              <button key={p.id} className={r.part === p.id ? 'on' : ''} onClick={() => set(i, { part: p.id, fromDay: false })} disabled={!!r.match}>
                {p.label}
              </button>
            ))}
          </div>
        </div>
      ))}
    </Modal>
  );
}
