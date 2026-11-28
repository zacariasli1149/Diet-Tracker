// 熱量係數：碳水 4、蛋白質 4、脂肪 9 kcal/g
export const kcalOf = (m) => (m?.c || 0) * 4 + (m?.p || 0) * 4 + (m?.f || 0) * 9;

export const r0 = (n) => Math.round(n || 0);
export const r1 = (n) => Math.round((n || 0) * 10) / 10;
export const num = (v) => {
  const n = parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};

export const newId = () =>
  (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2)).replace(/-/g, '');

export function todayStr(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return todayStr(new Date(y, m - 1, d + n));
}

const WEEK = ['日', '一', '二', '三', '四', '五', '六'];
export function prettyDate(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const t = todayStr();
  const label = dateStr === t ? '今天' : dateStr === addDays(t, -1) ? '昨天' : `週${WEEK[dt.getDay()]}`;
  return `${m}/${d} ${label}`;
}

export const fmtTime = (ts) => {
  if (!ts) return '';
  const d = new Date(ts);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

export const MEALS = [
  { id: 'breakfast', label: '早餐' },
  { id: 'lunch', label: '午餐' },
  { id: 'dinner', label: '晚餐' },
  { id: 'snack', label: '點心' },
];

export function defaultMeal() {
  const h = new Date().getHours();
  if (h < 10) return 'breakfast';
  if (h < 15) return 'lunch';
  if (h < 21) return 'dinner';
  return 'snack';
}

// 食物：basis = '100g'（每 100 公克的營養素）或 'serving'（每一份）
export function macrosForFood(food, amount) {
  const factor = food.basis === 'serving' ? num(amount) : num(amount) / 100;
  return { c: (food.c || 0) * factor, f: (food.f || 0) * factor, p: (food.p || 0) * factor };
}

export const unitLabel = (food) => (food.basis === 'serving' ? food.servingLabel || '份' : 'g');

export function basisLabel(food) {
  return food.basis === 'serving' ? `每 1 ${food.servingLabel || '份'}` : '每 100g';
}

export const DEFAULT_TARGETS = { c: 150, f: 50, p: 140 };
