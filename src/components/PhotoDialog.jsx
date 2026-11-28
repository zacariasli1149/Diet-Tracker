import { useRef, useState } from 'react';
import { analyzeFoodPhoto, resizeImage, getApiKey } from '../lib/ai';
import { syncEnabled } from '../lib/store';
import { put, softDelete } from '../lib/store';
import { MEALS, num, r1 } from '../lib/util';
import { Shell, MacroChips, useToast } from './ui';

const CONF = { high: '高', medium: '中', low: '低' };

export default function PhotoDialog({ date, meal: meal0, onClose, embedded }) {
  const toast = useToast();
  const fileRef = useRef();
  const [img, setImg] = useState(null);
  const [thumb, setThumb] = useState(null);
  const [hint, setHint] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [items, setItems] = useState(null);
  const [notes, setNotes] = useState('');
  const [meal, setMeal] = useState(meal0);

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErr('');
    setItems(null);
    try {
      setImg(await resizeImage(file));
      setThumb((await resizeImage(file, 240, 0.6)).dataUrl);
    } catch (ex) {
      setErr(ex.message);
    }
  };

  const analyze = async () => {
    setBusy(true);
    setErr('');
    try {
      const res = await analyzeFoodPhoto({ base64: img.base64, mediaType: img.mediaType, hint });
      setItems(
        res.items.map((it) => ({
          ...it,
          on: true,
          saveFood: false,
          base: { grams: it.grams, c: it.carbs_g, f: it.fat_g, p: it.protein_g },
          c: it.carbs_g,
          f: it.fat_g,
          p: it.protein_g,
        })),
      );
      setNotes(res.notes);
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  };

  const update = (i, patch) => setItems((arr) => arr.map((it, j) => (j === i ? { ...it, ...patch } : it)));

  // 改重量 → 營養素依比例縮放
  const changeGrams = (i, g) => {
    const it = items[i];
    const ratio = it.base.grams > 0 ? num(g) / it.base.grams : 0;
    update(i, { grams: g, c: r1(it.base.c * ratio), f: r1(it.base.f * ratio), p: r1(it.base.p * ratio) });
  };

  const total = (items || []).filter((i) => i.on).reduce((s, i) => ({ c: s.c + num(i.c), f: s.f + num(i.f), p: s.p + num(i.p) }), { c: 0, f: 0, p: 0 });

  const save = () => {
    const chosen = items.filter((i) => i.on);
    const ids = [];
    chosen.forEach((it, idx) => {
      const g = num(it.grams);
      let foodId = null;
      if (it.saveFood && g > 0) {
        const food = put('foods', {
          name: it.name,
          basis: '100g',
          c: r1((num(it.c) / g) * 100),
          f: r1((num(it.f) / g) * 100),
          p: r1((num(it.p) / g) * 100),
          note: `由照片估算建立。${it.assumption || ''}`,
        });
        foodId = food.id;
      }
      const log = put('logs', {
        date,
        meal,
        foodId,
        name: it.name,
        amount: g,
        unit: 'g',
        c: num(it.c),
        f: num(it.f),
        p: num(it.p),
        source: foodId ? 'food' : 'photo',
        thumb: idx === 0 ? thumb : undefined,
      });
      ids.push(log.id);
    });
    toast(`已加入 ${ids.length} 項`, { label: '復原', fn: () => ids.forEach((id) => softDelete('logs', id)) });
    onClose();
  };

  return (
    <Shell
      embedded={embedded}
      title="拍照分析"
      onClose={onClose}
      footer={
        items ? (
          <button className="btn primary" disabled={!items.some((i) => i.on)} onClick={save}>
            加入記錄
          </button>
        ) : (
          <button className="btn primary" disabled={!img || busy} onClick={analyze}>
            {busy ? '分析中…' : '開始分析'}
          </button>
        )
      }
    >
      {!getApiKey() && !syncEnabled() && <p className="warn">尚未設定 AI：請先開啟雲端同步（伺服器金鑰），或到「設定 → AI 照片辨識」填入金鑰。</p>}
      <input ref={fileRef} type="file" accept="image/*" hidden onChange={onFile} />
      {img ? (
        <img className="photo" src={img.dataUrl} alt="餐點" onClick={() => fileRef.current.click()} />
      ) : (
        <button className="photo-drop" onClick={() => fileRef.current.click()}>
          📷
          <span>拍照或選擇照片</span>
        </button>
      )}
      {!items && (
        <label className="field">
          <span>補充說明（選填，越詳細越準）</span>
          <textarea
            rows={2}
            value={hint}
            onChange={(e) => setHint(e.target.value)}
            placeholder="例：白飯我秤過 180g、雞腿去皮、少油"
          />
        </label>
      )}
      {err && <p className="error">{err}</p>}
      {busy && <p className="hint">AI 正在辨識食物與估算份量，通常需要 10–40 秒…</p>}

      {items && (
        <>
          <p className="hint">⚠️ 照片估算一般有 ±20–30% 誤差（尤其是油與醬汁）。請檢查並修正重量，有秤過的話直接填實際重量。</p>
          <div className="seg small">
            {MEALS.map((m) => (
              <button key={m.id} className={meal === m.id ? 'on' : ''} onClick={() => setMeal(m.id)}>
                {m.label}
              </button>
            ))}
          </div>
          {items.map((it, i) => (
            <div key={i} className={'ai-item' + (it.on ? '' : ' off')}>
              <div className="ai-head">
                <label className="check">
                  <input type="checkbox" checked={it.on} onChange={(e) => update(i, { on: e.target.checked })} />
                  <input className="inline-name" value={it.name} onChange={(e) => update(i, { name: e.target.value })} />
                </label>
                <span className={'conf ' + it.confidence}>可信度 {CONF[it.confidence]}</span>
              </div>
              <div className="grid4">
                <label className="field">
                  <span>重量 g</span>
                  <input type="number" inputMode="decimal" value={it.grams} onChange={(e) => changeGrams(i, e.target.value)} />
                </label>
                <label className="field">
                  <span>碳水</span>
                  <input type="number" inputMode="decimal" value={it.c} onChange={(e) => update(i, { c: e.target.value })} />
                </label>
                <label className="field">
                  <span>脂肪</span>
                  <input type="number" inputMode="decimal" value={it.f} onChange={(e) => update(i, { f: e.target.value })} />
                </label>
                <label className="field">
                  <span>蛋白質</span>
                  <input type="number" inputMode="decimal" value={it.p} onChange={(e) => update(i, { p: e.target.value })} />
                </label>
              </div>
              {it.assumption && <p className="note">💡 {it.assumption}</p>}
              <label className="check small">
                <input type="checkbox" checked={it.saveFood} onChange={(e) => update(i, { saveFood: e.target.checked })} /> 同時存入食物清單（每100g）
              </label>
            </div>
          ))}
          {notes && <p className="note">🧾 {notes}</p>}
          <div className="preview">
            合計 <MacroChips m={total} />
          </div>
        </>
      )}
    </Shell>
  );
}
