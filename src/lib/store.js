// 資料層：同一套 API，背後可以是「本機 localStorage」或「Firebase 雲端同步」
// 刪除一律是軟刪除（deletedAt），可以從「垃圾桶」還原。
import { useMemo, useSyncExternalStore } from 'react';
import * as F from './firebase';
import { newId } from './util';

export const COLLS = ['foods', 'logs', 'meta', 'backups'];
const LOCAL_KEY = 'dt:local';

const state = {
  mode: 'local', // 'local' | 'cloud'
  cloudConfigured: false,
  user: null,
  authReady: false,
  pending: false,
  data: Object.fromEntries(COLLS.map((c) => [c, new Map()])),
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

// ---------- 本機 ----------
function readLocal() {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_KEY) || '{}');
  } catch {
    return {};
  }
}
function loadLocalIntoState() {
  const raw = readLocal();
  for (const c of COLLS) state.data[c] = new Map(Object.entries(raw[c] || {}));
}
function persistLocal() {
  const out = {};
  for (const c of COLLS) out[c] = Object.fromEntries(state.data[c]);
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(out));
  } catch (e) {
    console.error('localStorage 寫入失敗', e);
    alert('本機儲存空間已滿，請到設定刪除舊備份或啟用雲端同步。');
  }
}
export function localHasData() {
  const raw = readLocal();
  return Object.keys(raw.foods || {}).length + Object.keys(raw.logs || {}).length > 0;
}

// ---------- 雲端 ----------
let unsubs = [];
function attachCloud(uid) {
  unsubs.forEach((u) => u());
  unsubs = [];
  for (const c of COLLS) state.data[c] = new Map();
  const pend = {};
  for (const c of COLLS) {
    unsubs.push(
      F.listen(uid, c, (docs, hasPending) => {
        state.data[c] = new Map(docs.map((d) => [d.id, d]));
        pend[c] = hasPending;
        state.pending = Object.values(pend).some(Boolean);
        emit();
      }),
    );
  }
}

export function initStore() {
  loadLocalIntoState();
  if (!F.getFb()) {
    state.authReady = true;
    emit();
    return;
  }
  state.cloudConfigured = true;
  F.onAuth((user) => {
    state.user = user ? { uid: user.uid, name: user.displayName, email: user.email, photo: user.photoURL } : null;
    state.authReady = true;
    if (user) {
      state.mode = 'cloud';
      attachCloud(user.uid);
    } else {
      unsubs.forEach((u) => u());
      unsubs = [];
      state.mode = 'local';
      loadLocalIntoState();
    }
    emit();
  });
}

// ---------- 寫入 ----------
const onErr = (e) => {
  console.error(e);
  alert('同步寫入失敗：' + (e?.message || e));
};

export function put(coll, docIn) {
  const d = { ...docIn, id: docIn.id || newId(), updatedAt: Date.now() };
  if (!d.createdAt) d.createdAt = d.updatedAt;
  if (state.mode === 'cloud') {
    // 不 await：Firestore 會先寫入本機快取，離線時排隊稍後上傳
    F.fsSet(state.user.uid, coll, d).catch(onErr);
  } else {
    state.data[coll].set(d.id, d);
    persistLocal();
    emit();
  }
  return d;
}

export function hardDelete(coll, id) {
  if (state.mode === 'cloud') F.fsDelete(state.user.uid, coll, id).catch(onErr);
  else {
    state.data[coll].delete(id);
    persistLocal();
    emit();
  }
}

export function softDelete(coll, id) {
  const d = state.data[coll].get(id);
  if (d) put(coll, { ...d, deletedAt: Date.now() });
}

export function restoreDoc(coll, id) {
  const d = state.data[coll].get(id);
  if (!d) return;
  const { deletedAt, ...rest } = d;
  put(coll, rest);
}

// ops: [{type:'set', coll, doc} | {type:'delete', coll, id}]
export function bulk(ops) {
  const now = Date.now();
  const norm = ops.map((o) => (o.type === 'set' ? { ...o, doc: { ...o.doc, updatedAt: now } } : o));
  if (state.mode === 'cloud') {
    F.fsBulk(state.user.uid, norm).catch(onErr);
  } else {
    for (const o of norm) {
      if (o.type === 'delete') state.data[o.coll].delete(o.id);
      else state.data[o.coll].set(o.doc.id, o.doc);
    }
    persistLocal();
    emit();
  }
}

// 把本機資料上傳到雲端（第一次登入時用）
export function uploadLocalToCloud() {
  const raw = readLocal();
  const ops = [];
  for (const c of COLLS) for (const d of Object.values(raw[c] || {})) ops.push({ type: 'set', coll: c, doc: d });
  bulk(ops);
  return ops.length;
}

// ---------- 讀取 ----------
export const getDoc = (coll, id) => state.data[coll].get(id);
export const getAll = (coll) => [...state.data[coll].values()];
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
  return useMemo(() => state.data.meta.get(id) || { id, ...fallback }, [v, id]);
}

export function useStoreState() {
  useStoreVersion();
  return state;
}
