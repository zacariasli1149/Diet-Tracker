// 訓練相關：部位、地點（不同國家的器材重量不同）、動作重量清單
import { put, getDoc, useMeta } from './store';

export const PARTS = [
  { id: 'chest', label: '胸' },
  { id: 'back', label: '背' },
  { id: 'shoulder', label: '肩' },
  { id: 'leg', label: '腿' },
  { id: 'arm', label: '手' },
];
export const partLabel = (id) => PARTS.find((p) => p.id === id)?.label || '其他';

const DEFAULT_LOC = {
  list: [
    { id: 'tw', name: '台灣' },
    { id: 'gi', name: '直布羅陀' },
  ],
  current: 'tw',
};

// 地點清單與「目前所在地點」（會同步到所有裝置）
export function useLocations() {
  const doc = useMeta('locations', DEFAULT_LOC);
  const list = doc.list?.length ? doc.list : DEFAULT_LOC.list;
  const current = list.some((l) => l.id === doc.current) ? doc.current : list[0].id;
  return { list, current, currentName: list.find((l) => l.id === current)?.name || '' };
}

export function saveLocations(patch) {
  const cur = getDoc('meta', 'locations') || { id: 'locations', ...DEFAULT_LOC };
  put('meta', { ...cur, ...patch, id: 'locations' });
}

export const weightAt = (lib, locId) => {
  const w = lib?.weights?.[locId];
  return w === 0 || w ? w : null;
};

// 菜單中的動作：有連到清單就用清單的名稱與「目前地點」的重量
export function resolveEx(e, locId) {
  if (e.exerciseId) {
    const lib = getDoc('exercises', e.exerciseId);
    return { ...e, name: lib?.name ?? e.name, weight: weightAt(lib, locId), linked: !!lib, libDeleted: !!lib?.deletedAt };
  }
  return { ...e, linked: false };
}

// 顯示用：「4 組 × 8 下 · 62.5 kg · 備註」
export function exSummary(e) {
  const parts = [];
  if (e.sets && e.reps) parts.push(`${e.sets} 組 × ${e.reps} 下`);
  else if (e.sets) parts.push(`${e.sets} 組`);
  else if (e.reps) parts.push(`${e.reps} 下`);
  if (e.weight === 0 || e.weight) parts.push(`${e.weight} kg`);
  else if (e.linked) parts.push('此地點尚未設定重量');
  const note = e.note ?? e.detail; // 舊版只有 detail 一個欄位
  if (note) parts.push(note);
  return parts.join(' · ');
}

// ---------- 從文字判斷部位 ----------
// 先比對「特定詞」（避免例如「反向飛鳥」被當成胸、「羅馬尼亞硬舉」被當成背）
const PART_RULES = [
  ['shoulder', ['反向飛鳥', '反飛鳥', '後三角', '後束', '面拉', 'face pull', 'rear delt', 'reverse fly']],
  ['leg', ['羅馬尼亞', '直腿硬舉', 'rdl', '腿彎舉', '腿屈伸', '腿伸展', 'leg curl', 'leg extension', 'leg press']],
  ['arm', ['二頭', '三頭', '彎舉', '錘式', '下壓', '法式', '窄握', '手臂', 'curl', 'tricep', 'bicep', 'hammer', 'pushdown', 'skull']],
  ['chest', ['胸', '臥推', '卧推', '飛鳥', '夾胸', '蝴蝶機', '伏地挺身', '雙槓', 'bench', 'chest', 'pec', 'fly', 'dip', 'push up', 'push-up']],
  ['back', ['背', '划船', '下拉', '引體', '硬舉', '聳肩', '拉背', 'row', 'pulldown', 'pull down', 'pull-up', 'pull up', 'chin', 'deadlift', 'lat ', 'shrug']],
  ['shoulder', ['肩', '推舉', '側平舉', '前平舉', '阿諾', 'shoulder', 'lateral', 'ohp', 'overhead', 'military', 'arnold', 'raise']],
  ['leg', ['腿', '蹲', '弓箭步', '臀', '小腿', '提踵', '保加利亞', 'squat', 'lunge', 'leg', 'calf', 'glute', 'hip thrust']],
  ['arm', ['臂', '手']],
];

export function guessPart(...texts) {
  for (const raw of texts) {
    const t = ` ${String(raw || '').toLowerCase()} `;
    for (const [part, words] of PART_RULES) if (words.some((w) => t.includes(w))) return part;
  }
  return null;
}

// 從舊版的文字欄位拆出「重量 / 組數 / 次數」，例如「4組 × 8下 @60kg」「4x8 60kg」
export function parseDetail(text) {
  let rest = String(text || '');
  const out = {};
  const wm = rest.match(/@?\s*(\d+(?:\.\d+)?)\s*(kg|公斤|ｋｇ)/i);
  if (wm) {
    out.weight = parseFloat(wm[1]);
    rest = rest.replace(wm[0], ' ');
  }
  const sr = rest.match(/(\d+)\s*組?\s*[x×xX*]\s*(\d+)\s*下?/);
  if (sr) {
    out.sets = parseInt(sr[1], 10);
    out.reps = parseInt(sr[2], 10);
    rest = rest.replace(sr[0], ' ');
  } else {
    const s = rest.match(/(\d+)\s*組/);
    if (s) {
      out.sets = parseInt(s[1], 10);
      rest = rest.replace(s[0], ' ');
    }
    const r = rest.match(/(\d+)\s*(下|次|reps?)/i);
    if (r) {
      out.reps = parseInt(r[1], 10);
      rest = rest.replace(r[0], ' ');
    }
  }
  out.note = rest.replace(/[\s,，、·@/]+/g, ' ').trim();
  return out;
}
