// 備份快照：每天自動一份（保留 30 份），也可手動建立 / 匯出 / 匯入。
// 開啟雲端同步時，備份存在 Cloudflare 伺服器（所有裝置共用）；沒開同步時存在這台裝置。
import { getAll, put, bulk, hardDelete, api, syncEnabled, syncNow } from './store';
import { addDays, todayStr } from './util';

const KEEP = 30;
const MAX_BYTES = 2_000_000; // 單份備份上限，太大時只保留近期的飲食紀錄
const DATA_COLLS = ['foods', 'logs', 'meta', 'exercises'];

function snapshotData() {
  const strip = (d) => {
    const { thumb, ...rest } = d; // 照片縮圖不放進備份，避免太大
    return rest;
  };
  const data = {
    foods: getAll('foods'),
    logs: getAll('logs').map(strip),
    meta: getAll('meta'),
    exercises: getAll('exercises'),
  };
  let logsSince = null;
  let json = JSON.stringify(data);
  // 太大時只保留近 N 天的飲食紀錄
  for (const days of [365, 180, 90, 30]) {
    if (json.length <= MAX_BYTES) break;
    logsSince = addDays(todayStr(), -days);
    data.logs = data.logs.filter((l) => l.date >= logsSince);
    json = JSON.stringify(data);
  }
  return { json, logsSince, data };
}

export function createBackup(reason = '手動備份') {
  const { json, logsSince, data } = snapshotData();
  const b = put('backups', {
    reason,
    logsSince,
    counts: {
      foods: data.foods.filter((d) => !d.deletedAt).length,
      logs: data.logs.filter((d) => !d.deletedAt).length,
      exercises: data.exercises.filter((d) => !d.deletedAt).length,
    },
    size: json.length,
    json,
  });
  pruneBackups();
  return b;
}

export function listBackups() {
  return getAll('backups').sort((a, b) => b.createdAt - a.createdAt);
}

function pruneBackups() {
  const all = listBackups();
  all.slice(KEEP).forEach((b) => hardDelete('backups', b.id));
}

export function maybeAutoBackup() {
  if (syncEnabled()) return; // 伺服器每天自動備份
  const latest = listBackups()[0];
  const hasData = getAll('foods').length + getAll('logs').length + getAll('meta').length + getAll('exercises').length > 0;
  if (!hasData) return;
  if (!latest || Date.now() - latest.createdAt > 24 * 3600 * 1000) createBackup('每日自動備份');
}

// 還原：快照裡的資料寫回；目前有、快照沒有的資料改成「軟刪除」（所以還原本身也能再還原）
export async function restoreFromData(data, logsSince = null) {
  if (syncEnabled()) await api('/backups', { reason: '匯入前自動備份' });
  else createBackup('還原前自動備份');
  const ops = [];
  for (const c of DATA_COLLS) {
    const snapDocs = data[c] || [];
    const ids = new Set(snapDocs.map((d) => d.id));
    const current = new Map(getAll(c).map((d) => [d.id, d]));
    for (const d of snapDocs) {
      const cur = current.get(d.id);
      const merged = cur?.thumb && !d.thumb ? { ...d, thumb: cur.thumb } : d;
      ops.push({ type: 'set', coll: c, doc: merged });
    }
    for (const cur of current.values()) {
      if (ids.has(cur.id) || cur.deletedAt) continue;
      if (c === 'logs' && logsSince && cur.date < logsSince) continue; // 超出快照範圍的舊紀錄不動
      ops.push({ type: 'set', coll: c, doc: { ...cur, deletedAt: Date.now() } });
    }
  }
  bulk(ops);
  return ops.length;
}

export function restoreBackup(b) {
  return restoreFromData(JSON.parse(b.json), b.logsSince);
}

// ---------- 伺服器備份（開啟同步時） ----------
export const listServerBackups = async () => (await api('/backups')).backups;
export const createServerBackup = (reason = '手動備份') => api('/backups', { reason });
export async function restoreServerBackup(id) {
  await syncNow(); // 先把這台裝置尚未上傳的變更送出
  const res = await api('/restore', { id });
  await syncNow(); // 拿回還原後的資料
  return res.changed;
}

export function exportJSON() {
  const data = { app: 'diet-tracker', version: 1, exportedAt: new Date().toISOString() };
  for (const c of DATA_COLLS) data[c] = getAll(c);
  const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `diet-tracker-${todayStr()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

export async function importJSONFile(file) {
  const data = JSON.parse(await file.text());
  if (data.app !== 'diet-tracker') throw new Error('不是本 App 匯出的檔案');
  return restoreFromData(data);
}
