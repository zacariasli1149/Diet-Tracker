import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged } from 'firebase/auth';
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  collection,
  doc,
  onSnapshot,
  setDoc,
  deleteDoc,
  writeBatch,
} from 'firebase/firestore';

const LS_KEY = 'dt:firebaseConfig';

// 從 Firebase 主控台複製的 firebaseConfig（JSON 或 JS 物件格式都可以）
export function parseConfig(text) {
  const t = (text || '').trim();
  if (!t) return null;
  try {
    const j = JSON.parse(t);
    if (j.apiKey && j.projectId) return j;
  } catch {
    /* 不是 JSON，改用寬鬆解析 */
  }
  const out = {};
  const re = /(\w+)\s*:\s*["'`]([^"'`]+)["'`]/g;
  let m;
  while ((m = re.exec(t))) out[m[1]] = m[2];
  return out.apiKey && out.projectId ? out : null;
}

export function loadConfig() {
  try {
    const saved = localStorage.getItem(LS_KEY);
    if (saved) return JSON.parse(saved);
  } catch {
    /* ignore */
  }
  const env = import.meta.env.VITE_FIREBASE_CONFIG;
  return env ? parseConfig(env) : null;
}

export function saveConfig(cfg) {
  try {
    if (cfg) localStorage.setItem(LS_KEY, JSON.stringify(cfg));
    else localStorage.removeItem(LS_KEY);
  } catch {
    /* ignore */
  }
}

let fb = null;
export function getFb() {
  if (fb) return fb;
  const cfg = loadConfig();
  if (!cfg) return null;
  const app = initializeApp(cfg);
  const db = initializeFirestore(app, {
    ignoreUndefinedProperties: true,
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  });
  fb = { app, db, auth: getAuth(app) };
  return fb;
}

export const signIn = () => signInWithPopup(getFb().auth, new GoogleAuthProvider());
export const logOut = () => signOut(getFb().auth);
export const onAuth = (cb) => onAuthStateChanged(getFb().auth, cb);

const ref = (uid, coll, id) => doc(getFb().db, 'users', uid, coll, id);

export function listen(uid, coll, cb) {
  return onSnapshot(collection(getFb().db, 'users', uid, coll), (snap) => {
    cb(snap.docs.map((d) => ({ ...d.data(), id: d.id })), snap.metadata.hasPendingWrites);
  });
}

export const fsSet = (uid, coll, d) => setDoc(ref(uid, coll, d.id), d);
export const fsDelete = (uid, coll, id) => deleteDoc(ref(uid, coll, id));

// 大量寫入（還原備份用），每批最多 400 筆。
// 不逐批 await，離線時也會先寫進本機快取。
export function fsBulk(uid, ops) {
  const commits = [];
  for (let i = 0; i < ops.length; i += 400) {
    const batch = writeBatch(getFb().db);
    for (const op of ops.slice(i, i + 400)) {
      if (op.type === 'delete') batch.delete(ref(uid, op.coll, op.id));
      else batch.set(ref(uid, op.coll, op.doc.id), op.doc);
    }
    commits.push(batch.commit());
  }
  return Promise.all(commits);
}
