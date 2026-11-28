import { useState } from 'react';
import { put, softDelete } from '../lib/store';
import { kcalOf, num, r0 } from '../lib/util';
import { Modal, NumField, TextField, useToast } from './ui';
import { restoreDoc } from '../lib/store';

// 新增 / 編輯食物清單中的食物
export default function FoodEditor({ food, initial, onClose, onSaved }) {
  const toast = useToast();
  const [f, setF] = useState(() => ({
    name: '',
    basis: '100g',
    servingLabel: '份',
    c: '',
    f: '',
    p: '',
    note: '',
    fav: false,
    ...initial,
    ...food,
  }));
  const set = (k) => (v) => setF((s) => ({ ...s, [k]: v }));
  const m = { c: num(f.c), f: num(f.f), p: num(f.p) };

  const save = () => {
    if (!f.name.trim()) return alert('請輸入食物名稱');
    const saved = put('foods', { ...f, name: f.name.trim(), c: m.c, f: m.f, p: m.p });
    toast(food ? '已更新食物' : '已加入食物清單');
    onSaved?.(saved);
    onClose();
  };

  const del = () => {
    softDelete('foods', food.id);
    toast(`已刪除「${food.name}」`, { label: '復原', fn: () => restoreDoc('foods', food.id) });
    onClose();
  };

  return (
    <Modal
      title={food ? '編輯食物' : '新增食物'}
      onClose={onClose}
      footer={
        <>
          {food && (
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
      <TextField label="名稱" value={f.name} onChange={set('name')} placeholder="例如：雞胸肉、義美豆漿" autoFocus={!food} />
      <div className="seg">
        <button className={f.basis === '100g' ? 'on' : ''} onClick={() => set('basis')('100g')}>
          每 100 公克
        </button>
        <button className={f.basis === 'serving' ? 'on' : ''} onClick={() => set('basis')('serving')}>
          每一份
        </button>
      </div>
      {f.basis === 'serving' && (
        <TextField label="單位名稱" value={f.servingLabel} onChange={set('servingLabel')} placeholder="顆、片、瓶、匙…" />
      )}
      <p className="hint">
        {f.basis === '100g'
          ? '照包裝「每 100 公克」的營養標示輸入，之後記錄時只要輸入吃了幾公克就會自動換算。'
          : `輸入「每 1 ${f.servingLabel || '份'}」的營養素，之後記錄時輸入吃了幾${f.servingLabel || '份'}。`}
      </p>
      <div className="grid3">
        <NumField label="碳水" value={f.c} onChange={set('c')} suffix="g" />
        <NumField label="脂肪" value={f.f} onChange={set('f')} suffix="g" />
        <NumField label="蛋白質" value={f.p} onChange={set('p')} suffix="g" />
      </div>
      <p className="kcal-line">
        = <b>{r0(kcalOf(m))}</b> kcal（{f.basis === '100g' ? '每 100g' : `每 1 ${f.servingLabel || '份'}`}）
      </p>
      <label className="field">
        <span>筆記</span>
        <textarea rows={3} value={f.note} onChange={(e) => set('note')(e.target.value)} placeholder="哪裡買的、怎麼煮、口味心得…" />
      </label>
      <label className="check">
        <input type="checkbox" checked={!!f.fav} onChange={(e) => set('fav')(e.target.checked)} /> ⭐ 常用（排在最前面）
      </label>
    </Modal>
  );
}
