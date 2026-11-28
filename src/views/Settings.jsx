import { useRef, useState } from 'react';
import { put, useMeta, useDocs, useStoreState, restoreDoc, hardDelete, uploadLocalToCloud, localHasData } from '../lib/store';
import { createBackup, restoreBackup, exportJSON, importJSONFile } from '../lib/backup';
import { getApiKey, setApiKey } from '../lib/ai';
import { parseConfig, saveConfig, loadConfig, signIn, logOut } from '../lib/firebase';
import { kcalOf, num, r0, fmtTime, prettyDate, DEFAULT_TARGETS } from '../lib/util';
import { NumField, useToast } from '../components/ui';


function Targets({ s }) {
  const toast = useToast();
  const [t, setT] = useState(() => ({ ...DEFAULT_TARGETS, ...s.targets }));
  const m = { c: num(t.c), f: num(t.f), p: num(t.p) };
  const k = kcalOf(m);
  const pct = (g, f) => (k ? r0(((g * f) / k) * 100) : 0);
  return (
    <section className="card">
      <h3>🎯 每日目標</h3>
      <div className="grid3">
        <NumField label="碳水" value={t.c} onChange={(v) => setT({ ...t, c: v })} suffix="g" />
        <NumField label="脂肪" value={t.f} onChange={(v) => setT({ ...t, f: v })} suffix="g" />
        <NumField label="蛋白質" value={t.p} onChange={(v) => setT({ ...t, p: v })} suffix="g" />
      </div>
      <p className="kcal-line">
        = <b>{r0(k)}</b> kcal / 天（碳 {pct(m.c, 4)}% · 脂 {pct(m.f, 9)}% · 蛋 {pct(m.p, 4)}%）
      </p>
      <button
        className="btn primary"
        onClick={() => {
          put('meta', { ...s, id: 'settings', targets: m });
          toast('目標已儲存');
        }}
      >
        儲存目標
      </button>
    </section>
  );
}

function Sync() {
  const toast = useToast();
  const st = useStoreState();
  const [text, setText] = useState('');
  const [show, setShow] = useState(!st.cloudConfigured);
  const cfg = loadConfig();

  const saveCfg = () => {
    const c = parseConfig(text);
    if (!c) return alert('看不懂這段設定，請貼上 Firebase 主控台的 firebaseConfig（要有 apiKey 與 projectId）');
    saveConfig(c);
    location.reload();
  };

  return (
    <section className="card">
      <h3>☁️ 雲端同步</h3>
      {st.cloudConfigured ? (
        st.user ? (
          <>
            <p>
              已登入：<b>{st.user.email}</b>
              <br />
              <small>{st.pending ? '⏳ 有變更等待上傳（離線時會自動排隊）' : '✅ 已同步'}</small>
            </p>
            {localHasData() && (
              <button
                className="btn"
                onClick={() => {
                  if (!confirm('把這台裝置「本機模式」的資料上傳到雲端？相同 ID 的資料會被覆蓋。')) return;
                  toast(`已上傳 ${uploadLocalToCloud()} 筆`);
                }}
              >
                上傳本機資料到雲端
              </button>
            )}
            <button className="btn ghost" onClick={() => logOut()}>
              登出
            </button>
          </>
        ) : (
          <>
            <p className="hint">目前是本機模式（資料只在這台裝置）。登入後即可跨裝置同步。</p>
            <button className="btn primary" onClick={() => signIn().catch((e) => alert('登入失敗：' + e.message))}>
              使用 Google 登入
            </button>
          </>
        )
      ) : (
        <p className="hint">尚未設定 Firebase，目前資料只存在這台裝置的瀏覽器。依 README 建立免費的 Firebase 專案後，把設定貼在下面。</p>
      )}
      <button className="link" onClick={() => setShow(!show)}>
        {show ? '隱藏' : '顯示'} Firebase 設定
      </button>
      {show && (
        <>
          {cfg && <p className="hint">目前專案：{cfg.projectId}</p>}
          <textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder={'const firebaseConfig = {\n  apiKey: "...",\n  authDomain: "...",\n  projectId: "...",\n  ...\n};'} />
          <div className="row-end">
            {cfg && (
              <button
                className="btn ghost danger"
                onClick={() => {
                  if (!confirm('移除 Firebase 設定並回到本機模式？雲端資料不會被刪除。')) return;
                  saveConfig(null);
                  location.reload();
                }}
              >
                移除設定
              </button>
            )}
            <button className="btn primary" onClick={saveCfg}>
              儲存並重新載入
            </button>
          </div>
        </>
      )}
    </section>
  );
}

function ApiKey() {
  const toast = useToast();
  const [k, setK] = useState(getApiKey());
  return (
    <section className="card">
      <h3>📷 AI 照片辨識</h3>
      <p className="hint">
        需要 Anthropic API Key（到 platform.claude.com 申請，按用量計費，一張照片大約幾美分）。金鑰只存在這台裝置，不會同步到雲端；換手機要重新輸入。
      </p>
      <input type="password" value={k} onChange={(e) => setK(e.target.value)} placeholder="sk-ant-..." autoComplete="off" />
      <div className="row-end">
        <button
          className="btn primary"
          onClick={() => {
            setApiKey(k);
            toast(k ? 'API Key 已儲存' : 'API Key 已移除');
          }}
        >
          儲存
        </button>
      </div>
    </section>
  );
}

function Trash() {
  const toast = useToast();
  const foods = useDocs('foods', { deleted: true });
  const logs = useDocs('logs', { deleted: true });
  const items = [...foods.map((d) => ({ ...d, coll: 'foods' })), ...logs.map((d) => ({ ...d, coll: 'logs' }))].sort((a, b) => b.deletedAt - a.deletedAt);
  const [all, setAll] = useState(false);
  return (
    <section className="card">
      <h3>🗑️ 垃圾桶 {items.length > 0 && <small>{items.length}</small>}</h3>
      {!items.length && <p className="hint">沒有已刪除的項目。</p>}
      <ul className="list">
        {(all ? items : items.slice(0, 8)).map((d) => (
          <li key={d.coll + d.id}>
            <div>
              <b>{d.name}</b>
              <small>
                {d.coll === 'foods' ? '食物清單' : `記錄 · ${prettyDate(d.date)}`} · 刪除於 {fmtTime(d.deletedAt)}
              </small>
            </div>
            <button
              className="btn small"
              onClick={() => {
                restoreDoc(d.coll, d.id);
                toast(`已還原：${d.name}`);
              }}
            >
              還原
            </button>
            <button
              className="btn small ghost danger"
              onClick={() => confirm(`永久刪除「${d.name}」？這個動作無法復原。`) && hardDelete(d.coll, d.id)}
            >
              永久刪除
            </button>
          </li>
        ))}
      </ul>
      {items.length > 8 && (
        <button className="link" onClick={() => setAll(!all)}>
          {all ? '收起' : `顯示全部 ${items.length} 項`}
        </button>
      )}
    </section>
  );
}

function Backups() {
  const toast = useToast();
  const backups = useDocs('backups').sort((a, b) => b.createdAt - a.createdAt);
  const fileRef = useRef();
  return (
    <section className="card">
      <h3>🛟 備份與還原</h3>
      <p className="hint">每天第一次開啟 App 會自動備份（保留最近 30 份）。還原前會先自動備份目前的狀態，所以還原錯了也能再還原回來。</p>
      <div className="row-end wrap">
        <button className="btn" onClick={() => (createBackup('手動備份'), toast('已建立備份'))}>
          立即備份
        </button>
        <button className="btn" onClick={exportJSON}>
          匯出檔案
        </button>
        <button className="btn" onClick={() => fileRef.current.click()}>
          從檔案匯入
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f || !confirm('用這個檔案的內容取代目前的資料？（目前狀態會先自動備份）')) return;
            try {
              await importJSONFile(f);
              toast('已匯入');
            } catch (ex) {
              alert('匯入失敗：' + ex.message);
            }
          }}
        />
      </div>
      <ul className="list">
        {backups.map((b) => (
          <li key={b.id}>
            <div>
              <b>{fmtTime(b.createdAt)}</b>
              <small>
                {b.reason} · 食物 {b.counts?.foods ?? '?'} · 記錄 {b.counts?.logs ?? '?'}
                {b.logsSince && `（記錄自 ${b.logsSince}）`}
              </small>
            </div>
            <button
              className="btn small"
              onClick={() => {
                if (!confirm(`把所有資料還原到 ${fmtTime(b.createdAt)} 的狀態？`)) return;
                restoreBackup(b);
                toast('已還原');
              }}
            >
              還原
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function Settings() {
  const s = useMeta('settings', { targets: DEFAULT_TARGETS });
  return (
    <div className="page">
      <Targets key={s.updatedAt || 0} s={s} />
      <Sync />
      <ApiKey />
      <Trash />
      <Backups />
      <p className="hint center">減脂日記 v0.1.1</p>
    </div>
  );
}
