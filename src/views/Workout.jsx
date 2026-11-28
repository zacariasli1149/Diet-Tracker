import { useState } from 'react';
import { put, useMeta, getDoc, useStoreVersion } from '../lib/store';
import { newId, fmtTime } from '../lib/util';
import { Modal, NumField, TextField, useToast } from '../components/ui';
import { IconCheck, IconChevron } from '../components/icons';
import { exSummary, partLabel, resolveEx, useLocations, weightAt } from '../lib/workout';
import Exercises, { ExerciseBrowser, ExerciseLibEditor, LocationBar } from './Exercises';
import ImportLegacy, { legacyItems } from './ImportLegacy';

const emptyPlan = () => ({
  cycle: 1,
  history: [],
  days: Array.from({ length: 7 }, (_, i) => ({ title: `第 ${i + 1} 天`, done: false, exercises: [] })),
});

function TitleInput({ value, onSave }) {
  const [v, setV] = useState(value);
  return <input className="inline-name" value={v} onChange={(e) => setV(e.target.value)} onBlur={() => v !== value && onSave(v)} />;
}

const toNum = (v) => {
  const n = parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : null;
};

// 菜單裡的一個動作：從動作清單選（重量自動帶入），只要填組數、次數
function PlanExerciseEditor({ ex, onSave, onDelete, onClose }) {
  const { current, currentName } = useLocations();
  const legacy = ex && !ex.exerciseId; // 舊版：名稱與重量直接存在菜單裡
  const [mode, setMode] = useState(legacy ? 'legacy' : ex ? 'form' : 'pick');
  const [libId, setLibId] = useState(ex?.exerciseId || null);
  const [sets, setSets] = useState(ex?.sets ?? '');
  const [reps, setReps] = useState(ex?.reps ?? '');
  const [note, setNote] = useState(ex?.note ?? ex?.detail ?? '');
  const [name, setName] = useState(ex?.name || '');
  const [weight, setWeight] = useState(ex?.weight ?? '');
  const [editLib, setEditLib] = useState(false);
  const lib = libId ? getDoc('exercises', libId) : null;
  useStoreVersion(); // 清單裡的重量被修改時即時更新
  const w = weightAt(lib, current);

  const save = () => {
    const base = { id: ex?.id || newId(), done: ex?.done || false, sets: toNum(sets), reps: toNum(reps), note: note.trim() };
    if (mode === 'legacy') {
      if (!name.trim()) return alert('請輸入動作名稱');
      return onSave({ ...base, name: name.trim(), weight: toNum(weight) });
    }
    if (!lib) return alert('請先選擇動作');
    onSave({ ...base, exerciseId: lib.id, name: lib.name });
  };

  const footer =
    mode === 'pick' ? null : (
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
    );

  return (
    <Modal title={mode === 'pick' ? '選擇動作' : ex ? '編輯菜單動作' : '新增菜單動作'} onClose={onClose} footer={footer}>
      {mode === 'pick' && (
        <>
          {ex && (
            <button className="link" onClick={() => setMode(legacy ? 'legacy' : 'form')}>
              ← 返回
            </button>
          )}
          <ExerciseBrowser
            pickMode
            newInitial={legacy ? { name, weights: toNum(weight) ? { [current]: toNum(weight) } : {} } : undefined}
            onPick={(it) => {
              setLibId(it.id);
              setMode('form');
            }}
          />
        </>
      )}
      {mode === 'form' && lib && (
        <div className="picked">
          <b>
            <span className="part-tag">{partLabel(lib.part)}</span>
            {lib.name}
          </b>
          <small>
            {currentName}：{w === null ? '尚未設定重量' : `${w} kg`}
            {' · '}
            <button className="link inline" onClick={() => setEditLib(true)}>
              修改重量
            </button>
            {' · '}
            <button className="link inline" onClick={() => setMode('pick')}>
              換動作
            </button>
          </small>
          {lib.deletedAt && <small className="error">這個動作已從清單刪除，可到設定 → 垃圾桶還原</small>}
        </div>
      )}
      {mode === 'legacy' && (
        <>
          <p className="warn">
            這是舊版動作，重量直接寫在菜單裡。
            <button className="link inline" onClick={() => setMode('pick')}>
              改用動作清單 →
            </button>
          </p>
          <TextField label="動作名稱" value={name} onChange={setName} />
          <NumField label="重量" value={weight} onChange={setWeight} suffix="kg" />
        </>
      )}
      {mode !== 'pick' && (
        <>
          <div className="grid2">
            <NumField label="組數" value={sets} onChange={setSets} suffix="組" step="1" />
            <NumField label="次數" value={reps} onChange={setReps} suffix="下" step="1" />
          </div>
          <TextField label="備註（選填）" value={note} onChange={setNote} placeholder="例如：最後一組力竭、休息 90 秒" />
        </>
      )}
      {editLib && lib && <ExerciseLibEditor item={lib} onClose={() => setEditLib(false)} />}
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
  const [importing, setImporting] = useState(false);
  const { current } = useLocations();
  useStoreVersion();
  const [view, setView] = useState(() => {
    try {
      return localStorage.getItem('dt:workoutView') || 'plan';
    } catch {
      return 'plan';
    }
  });
  const chooseView = (v) => {
    setView(v);
    try {
      localStorage.setItem('dt:workoutView', v);
    } catch {
      /* ignore */
    }
  };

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
      toast(`第 ${plan.cycle || 1} 輪完成！重新從第 1 天開始`);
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

  const top = (
    <>
      <div className="seg">
        <button className={view === 'plan' ? 'on' : ''} onClick={() => chooseView('plan')}>
          訓練菜單
        </button>
        <button className={view === 'lib' ? 'on' : ''} onClick={() => chooseView('lib')}>
          動作重量
        </button>
      </div>
      <LocationBar />
    </>
  );

  if (view === 'lib')
    return (
      <div className="page">
        {top}
        <Exercises />
      </div>
    );

  return (
    <div className="page">
      {top}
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

      {legacyItems(plan).length > 0 && (
        <div className="warn import-banner">
          <span>菜單裡有 {legacyItems(plan).length} 個動作還沒放進「動作重量」清單</span>
          <button className="btn small primary" onClick={() => setImporting(true)}>
            一鍵匯入
          </button>
        </div>
      )}

      <div className="row-end">
        <button className={'btn' + (editMode ? ' primary' : '')} onClick={() => setEditMode(!editMode)}>
          {editMode ? '完成編輯' : '編輯菜單'}
        </button>
      </div>

      {plan.days.map((d, i) => {
        const isOpen = open === i || editMode;
        return (
          <section key={i} className={'card day' + (d.done ? ' done' : '') + (i === nextIdx ? ' next' : '')}>
            <div className="day-head">
              <button className={'big-check' + (d.done ? ' on' : '')} onClick={() => setDay(i, { done: !d.done })} aria-label="完成">
                {d.done && <IconCheck size={20} strokeWidth={3} />}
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
                {d.exercises.map((e0, idx) => {
                  const e = resolveEx(e0, current);
                  return (
                  <li key={e.id} className={e.done ? 'done' : ''}>
                    {editMode ? (
                      <>
                        <div className="ex-move">
                          <button onClick={() => moveEx(i, idx, -1)} aria-label="上移">
                            <IconChevron dir="up" size={16} />
                          </button>
                          <button onClick={() => moveEx(i, idx, 1)} aria-label="下移">
                            <IconChevron dir="down" size={16} />
                          </button>
                        </div>
                        <button className="ex-body" onClick={() => setEdit({ day: i, ex: e0 })}>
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
                  );
                })}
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

      {importing && <ImportLegacy plan={plan} onClose={() => setImporting(false)} />}

      {edit && (
        <PlanExerciseEditor
          ex={edit.ex}
          onClose={() => setEdit(null)}
          onSave={(ex) => {
            const list = plan.days[edit.day].exercises;
            const exercises = edit.ex ? list.map((e) => (e.id === ex.id ? ex : e)) : [...list, ex];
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
