import { useState } from 'react';
import { put, useMeta, getDoc } from '../lib/store';
import { newId, fmtTime } from '../lib/util';
import { Modal, NumField, TextField, useToast } from '../components/ui';

const emptyPlan = () => ({
  cycle: 1,
  history: [],
  days: Array.from({ length: 7 }, (_, i) => ({ title: `第 ${i + 1} 天`, done: false, exercises: [] })),
});

function TitleInput({ value, onSave }) {
  const [v, setV] = useState(value);
  return <input className="inline-name" value={v} onChange={(e) => setV(e.target.value)} onBlur={() => v !== value && onSave(v)} />;
}

// 顯示用：「4 組 × 8 下 · 60 kg」，再接備註
export function exSummary(e) {
  const parts = [];
  if (e.sets && e.reps) parts.push(`${e.sets} 組 × ${e.reps} 下`);
  else if (e.sets) parts.push(`${e.sets} 組`);
  else if (e.reps) parts.push(`${e.reps} 下`);
  if (e.weight) parts.push(`${e.weight} kg`);
  const note = e.note ?? e.detail; // 舊版只有 detail 一個欄位
  if (note) parts.push(note);
  return parts.join(' · ');
}

const toNum = (v) => {
  const n = parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : null;
};

function ExerciseEditor({ ex, onSave, onDelete, onClose }) {
  const [name, setName] = useState(ex?.name || '');
  const [weight, setWeight] = useState(ex?.weight ?? '');
  const [sets, setSets] = useState(ex?.sets ?? '');
  const [reps, setReps] = useState(ex?.reps ?? '');
  const [note, setNote] = useState(ex?.note ?? ex?.detail ?? '');
  const save = () => {
    if (!name.trim()) return alert('請輸入動作名稱');
    const { detail, ...rest } = ex || {};
    onSave({ ...rest, id: ex?.id || newId(), name: name.trim(), weight: toNum(weight), sets: toNum(sets), reps: toNum(reps), note: note.trim() });
  };
  return (
    <Modal
      title={ex ? '編輯動作' : '新增動作'}
      onClose={onClose}
      footer={
        <>
          {ex && (
            <button className="btn danger ghost" onClick={onDelete}>
              刪除
            </button>
          )}
          <button className="btn primary" onClick={save}>
            儲存
          </button>
        </>
      }
    >
      <TextField label="動作名稱" value={name} onChange={setName} placeholder="例如：槓鈴臥推" autoFocus />
      <div className="grid3">
        <NumField label="重量" value={weight} onChange={setWeight} suffix="kg" />
        <NumField label="組數" value={sets} onChange={setSets} suffix="組" step="1" />
        <NumField label="次數" value={reps} onChange={setReps} suffix="下" step="1" />
      </div>
      <TextField label="備註（選填）" value={note} onChange={setNote} placeholder="例如：最後一組力竭、休息 90 秒" />
    </Modal>
  );
}

export default function Workout() {
  const toast = useToast();
  const stored = useMeta('workout', {});
  const plan = stored.days ? stored : { ...emptyPlan(), id: 'workout' };
  const [open, setOpen] = useState(null);
  const [edit, setEdit] = useState(null); // {day, ex}
  const [editMode, setEditMode] = useState(false);

  const doneCount = plan.days.filter((d) => d.done).length;
  const nextIdx = plan.days.findIndex((d) => !d.done);

  const save = (days) => {
    // 七天全部完成 → 自動開始新的一輪
    if (days.every((d) => d.done)) {
      const reset = days.map((d) => ({ ...d, done: false, exercises: d.exercises.map((e) => ({ ...e, done: false })) }));
      put('meta', {
        ...plan,
        days: reset,
        cycle: (plan.cycle || 1) + 1,
        history: [...(plan.history || []), { cycle: plan.cycle || 1, completedAt: Date.now() }].slice(-100),
      });
      toast(`🎉 第 ${plan.cycle || 1} 輪完成！重新從第 1 天開始`);
      setOpen(null);
    } else {
      put('meta', { ...plan, days });
    }
  };

  const setDay = (i, patch) => save(plan.days.map((d, j) => (j === i ? { ...d, ...patch } : d)));

  const toggleEx = (i, exId) => {
    const d = plan.days[i];
    const exercises = d.exercises.map((e) => (e.id === exId ? { ...e, done: !e.done } : e));
    const allDone = exercises.length > 0 && exercises.every((e) => e.done);
    setDay(i, { exercises, done: allDone ? true : d.done });
  };

  const moveEx = (i, idx, dir) => {
    const ex = [...plan.days[i].exercises];
    const j = idx + dir;
    if (j < 0 || j >= ex.length) return;
    [ex[idx], ex[j]] = [ex[j], ex[idx]];
    setDay(i, { exercises: ex });
  };

  const resetCycle = () => {
    if (!confirm('確定把這一輪的打勾全部清除嗎？（輪數不會增加）')) return;
    put('meta', { ...plan, days: plan.days.map((d) => ({ ...d, done: false, exercises: d.exercises.map((e) => ({ ...e, done: false })) })) });
  };

  return (
    <div className="page">
      <section className="card cycle">
        <div>
          <b>第 {plan.cycle || 1} 輪</b>
          <small>
            已完成 {doneCount} / 7 天{nextIdx >= 0 && ` · 下一個：${plan.days[nextIdx].title}`}
          </small>
        </div>
        <div className="dots">
          {plan.days.map((d, i) => (
            <i key={i} className={d.done ? 'on' : i === nextIdx ? 'next' : ''} />
          ))}
        </div>
      </section>

      <div className="row-end">
        <button className={'btn' + (editMode ? ' primary' : '')} onClick={() => setEditMode(!editMode)}>
          {editMode ? '完成編輯' : '✏️ 編輯菜單'}
        </button>
      </div>

      {plan.days.map((d, i) => {
        const isOpen = open === i || editMode;
        return (
          <section key={i} className={'card day' + (d.done ? ' done' : '') + (i === nextIdx ? ' next' : '')}>
            <div className="day-head">
              <button className={'big-check' + (d.done ? ' on' : '')} onClick={() => setDay(i, { done: !d.done })} aria-label="完成">
                {d.done ? '✓' : ''}
              </button>
              {editMode ? (
                <TitleInput value={d.title} onSave={(title) => setDay(i, { title })} />
              ) : (
                <button className="day-title" onClick={() => setOpen(open === i ? null : i)}>
                  <b>{d.title}</b>
                  <small>{d.exercises.length ? `${d.exercises.length} 個動作` : '尚未安排'}</small>
                </button>
              )}
            </div>
            {isOpen && (
              <ul className="ex-list">
                {d.exercises.map((e, idx) => (
                  <li key={e.id} className={e.done ? 'done' : ''}>
                    {editMode ? (
                      <>
                        <div className="ex-move">
                          <button onClick={() => moveEx(i, idx, -1)}>▲</button>
                          <button onClick={() => moveEx(i, idx, 1)}>▼</button>
                        </div>
                        <button className="ex-body" onClick={() => setEdit({ day: i, ex: e })}>
                          <b>{e.name}</b>
                          <small>{exSummary(e)}</small>
                        </button>
                      </>
                    ) : (
                      <label className="check">
                        <input type="checkbox" checked={!!e.done} onChange={() => toggleEx(i, e.id)} />
                        <span>
                          <b>{e.name}</b>
                          <small>{exSummary(e)}</small>
                        </span>
                      </label>
                    )}
                  </li>
                ))}
                {editMode && (
                  <li>
                    <button className="btn ghost" onClick={() => setEdit({ day: i, ex: null })}>
                      ＋ 新增動作
                    </button>
                  </li>
                )}
                {!editMode && !d.exercises.length && <li className="hint">點「編輯菜單」加入這天的訓練動作</li>}
              </ul>
            )}
          </section>
        );
      })}

      <div className="row-end">
        <button className="btn ghost" onClick={resetCycle}>
          清除本輪打勾
        </button>
      </div>

      {plan.history?.length > 0 && (
        <section className="card">
          <h3>完成紀錄</h3>
          <ul className="list">
            {[...plan.history].reverse().slice(0, 10).map((h) => (
              <li key={h.cycle + '-' + h.completedAt}>
                <div>
                  <b>第 {h.cycle} 輪</b>
                  <small>完成於 {fmtTime(h.completedAt)}</small>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {edit && (
        <ExerciseEditor
          ex={edit.ex}
          onClose={() => setEdit(null)}
          onSave={(ex) => {
            const list = plan.days[edit.day].exercises;
            const exercises = edit.ex ? list.map((e) => (e.id === ex.id ? ex : e)) : [...list, { ...ex, done: false }];
            setDay(edit.day, { exercises });
            setEdit(null);
          }}
          onDelete={() => {
            const dayIdx = edit.day;
            const before = plan.days[dayIdx].exercises;
            setDay(dayIdx, { exercises: before.filter((e) => e.id !== edit.ex.id) });
            toast(`已刪除「${edit.ex.name}」`, {
              label: '復原',
              fn: () => {
                const cur = getDoc('meta', 'workout');
                if (cur) put('meta', { ...cur, days: cur.days.map((d, j) => (j === dayIdx ? { ...d, exercises: before } : d)) });
              },
            });
            setEdit(null);
          }}
        />
      )}
    </div>
  );
}
