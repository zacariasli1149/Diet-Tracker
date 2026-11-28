// 資料層：資料一律先存在這台裝置（IndexedDB），開啟雲端同步後再與 Cloudflare 雙向同步。
// 刪除一律是軟刪除（deletedAt），可以從「垃圾桶」還原；永久刪除則留下墓碑（purged）讓其他裝置也刪掉。
import { useMemo, useSyncExternalStore } from 'react';
import * as idb from './idb';
import { newId } from './util';

export const COLLS = ['foods', 'logs', 'meta', 'exercises', 'backups'];
const SYNCED = new Set(['foods', 'logs', 'meta', 'exercises']); // backups 只用在「沒開同步」時，同步時改用伺服器備份

const LS = { token: 'dt:syncToken', seq: 'dt:syncSeq', last: 'dt:lastSync', dirty: 'dt:dirty' };
const ls = {
  get: (k) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k, v) => {
    try {
      if (v == null) localStorage.removeItem(k);
      else localStorage.setItem(k, v);
    } catch {
      /* ignore */
    }
  },
};

const state = {
  ready: false,
  data: Object.fromEntries(COLLS.map((c) => [c, new Map()])),
  sync: {
    enabled: !!ls.get(LS.token),
    status: 'idle', // idle | syncing | ok | error | offline
    error: '',
    lastSyncAt: Number(ls.get(LS.last)) || 0,
    pending: 0,
  },
};

let version = 0;
const listeners = new Set();
const emit = () => {
  version++;
  listeners.forEach((fn) => fn());
};
const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

let dirty = new Set(JSON.parse(ls.get(LS.dirty) || '[]'));
const saveDirty = () => {
  ls.set(LS.dirty, JSON.stringify([...dirty]));
  state.sync.pending = dirty.size;
};

// ---------- 初始化 ----------
export async function initStore() {
  try {
    for (const { coll, doc } of await idb.loadAll()) if (state.data[coll]) state.data[coll].set(doc.id, doc);
    // 舊版（localStorage）資料搬家
    const old = ls.get('dt:local');
    if (old) {
      const raw = JSON.parse(old);
      const entries = [];
      for (const c of COLLS) for (const d of Object.values(raw[c] || {})) entries.push({ coll: c, doc: d });
      applyLocal(entries, { markDirty: true });
      ls.set('dt:local', null);
    }
  } catch (e) {
    console.error(e);
    alert('無法開啟本機資料庫（可能是無痕模式）。資料將不會被保存。');
  }
  state.ready = true;
  saveDirty();
  emit();
  startSyncLoop();
}

// ---------- 寫入 ----------
function applyLocal(entries, { markDirty }) {
  for (const { coll, doc } of entries) {
    state.data[coll].set(doc.id, doc);
    if (markDirty && SYNCED.has(coll)) dirty.add(`${coll}/${doc.id}`);
  }
  idb.putMany(entries).catch((e) => {
    console.error(e);
    alert('本機儲存失敗：' + e.message);
  });
  saveDirty();
  emit();
  if (markDirty) scheduleSync();
}

export function put(coll, docIn) {
  const d = { ...docIn, id: docIn.id || newId(), updatedAt: Date.now() };
  if (!d.createdAt) d.createdAt = d.updatedAt;
  for (const k of Object.keys(d)) if (d[k] === undefined) delete d[k];
  applyLocal([{ coll, doc: d }], { markDirty: true });
  return d;
}

export function hardDelete(coll, id) {
  applyLocal([{ coll, doc: { id, purged: true, updatedAt: Date.now() } }], { markDirty: true });
}

export function softDelete(coll, id) {
  const d = getDoc(coll, id);
  if (d) put(coll, { ...d, deletedAt: Date.now() });
}

export function restoreDoc(coll, id) {
  const d = getDoc(coll, id);
  if (!d) return;
  const { deletedAt, ...rest } = d;
  put(coll, rest);
}

// ops: [{type:'set', coll, doc} | {type:'delete', coll, id}]
export function bulk(ops) {
  const now = Date.now();
  applyLocal(
    ops.map((o) => (o.type === 'delete' ? { coll: o.coll, doc: { id: o.id, purged: true, updatedAt: now } } : { coll: o.coll, doc: { ...o.doc, updatedAt: now } })),
    { markDirty: true },
  );
}

// ---------- 讀取 ----------
export const getDoc = (coll, id) => {
  const d = state.data[coll].get(id);
  return d && !d.purged ? d : undefined;
};
export const getAll = (coll) => [...state.data[coll].values()].filter((d) => !d.purged);
export const getState = () => state;

export function useStoreVersion() {
  return useSyncExternalStore(subscribe, () => version);
}

export function useDocs(coll, { deleted = false } = {}) {
  const v = useStoreVersion();
  return useMemo(
    () => getAll(coll).filter((d) => (deleted ? !!d.deletedAt : !d.deletedAt)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [v, coll, deleted],
  );
}

export function useMeta(id, fallback) {
  const v = useStoreVersion();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => getDoc('meta', id) || { id, ...fallback }, [v, id]);
}

export function useStoreState() {
  useStoreVersion();
  return state;
}

// ---------- 雲端同步（Cloudflare） ----------
export class ApiError extends Error {
  constructor(message, status, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function api(path, body, token = ls.get(LS.token)) {
  let res;
  try {
    res = await fetch('/api' + path, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('連線失敗，請檢查網路', 0, 'network');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error || `伺服器錯誤（${res.status}）`, res.status, data.code);
  return data;
}

const setSync = (patch) => {
  Object.assign(state.sync, patch);
  emit();
};

let syncing = false;
let again = false;
let timer;

export function scheduleSync(delay = 1500) {
  if (!state.sync.enabled) return;
  clearTimeout(timer);
  timer = setTimeout(syncNow, delay);
}

export async function syncNow() {
  if (!state.sync.enabled) return;
  if (syncing) {
    again = true;
    return;
  }
  if (!navigator.onLine) return setSync({ status: 'offline' });
  syncing = true;
  setSync({ status: 'syncing', error: '' });
  try {
    let seq = Number(ls.get(LS.seq)) || 0;
    for (let guard = 0; guard < 200; guard++) {
      const keys = [...dirty].slice(0, 200);
      const sent = new Map();
      const changes = [];
      for (const k of keys) {
        const [coll, id] = k.split('/');
        const doc = state.data[coll]?.get(id);
        if (doc) {
          changes.push({ coll, doc });
          sent.set(k, doc.updatedAt);
        } else dirty.delete(k);
      }
      const res = await api('/sync', { since: seq, changes });
      // 送出後沒再被修改的，才算上傳完成
      for (const [k, ts] of sent) {
        const [coll, id] = k.split('/');
        if (state.data[coll].get(id)?.updatedAt === ts) dirty.delete(k);
      }
      const incoming = res.docs.filter(({ coll, doc }) => {
        const local = state.data[coll]?.get(doc.id);
        return !(local && dirty.has(`${coll}/${doc.id}`) && local.updatedAt > doc.updatedAt);
      });
      if (incoming.length) applyLocal(incoming, { markDirty: false });
      seq = res.seq;
      ls.set(LS.seq, String(seq));
      saveDirty();
      if (!res.more && !(dirty.size && keys.length)) break;
    }
    const now = Date.now();
    ls.set(LS.last, String(now));
    setSync({ status: 'ok', lastSyncAt: now });
  } catch (e) {
    setSync({ status: e.code === 'network' ? 'offline' : 'error', error: e.message });
  } finally {
    syncing = false;
    if (again) {
      again = false;
      scheduleSync(300);
    }
  }
}

let loopStarted = false;
function startSyncLoop() {
  if (loopStarted) return;
  loopStarted = true;
  const kick = () => document.visibilityState === 'visible' && scheduleSync(200);
  document.addEventListener('visibilitychange', kick);
  window.addEventListener('online', kick);
  window.addEventListener('focus', kick);
  setInterval(kick, 60_000);
  kick();
}

// 開啟同步：先驗證密碼，再把這台裝置的資料全部標記上傳（與雲端合併）
export async function enableSync(token) {
  await api('/ping', null, token);
  ls.set(LS.token, token);
  ls.set(LS.seq, '0');
  for (const c of SYNCED) for (const id of state.data[c].keys()) dirty.add(`${c}/${id}`);
  saveDirty();
  setSync({ enabled: true, status: 'idle', error: '' });
  await syncNow();
}

export function disableSync() {
  ls.set(LS.token, null);
  ls.set(LS.seq, null);
  ls.set(LS.last, null);
  dirty = new Set();
  saveDirty();
  setSync({ enabled: false, status: 'idle', error: '', lastSyncAt: 0 });
}

export const syncEnabled = () => state.sync.enabled;
