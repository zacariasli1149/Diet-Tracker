import { useCallback, useEffect, useRef, useState } from 'react';
import { put, useMeta, useDocs, useStoreState, restoreDoc, hardDelete, enableSync, disableSync, syncNow } from '../lib/store';
import { createBackup, restoreBackup, exportJSON, importJSONFile, listServerBackups, createServerBackup, restoreServerBackup } from '../lib/backup';
import { getApiKey, setApiKey } from '../lib/ai';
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

const fmtFull = (ts) => (ts ? new Date(ts).toLocaleString('zh-TW') : '');

function Sync() {
  const toast = useToast();
  const st = useStoreState();
  const s = st.sync;
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);

  const enable = async () => {
    if (!token.trim()) return;
    setBusy(true);
    try {
      await enableSync(token.trim());
      setToken('');
      toast('雲端同步已開啟');
    } catch (e) {
      alert(e.code === 'not_configured' ? '伺服器還沒設定同步密碼（SYNC_TOKEN），請先到 Cloudflare 設定。' : e.message);
    } finally {
      setBusy(false);
    }
  };

  let line;
  if (s.status === 'syncing') line = '同步中…';
  else if (s.status === 'error') line = <span className="error">同步失敗：{s.error}</span>;
  else if (s.status === 'offline') line = '離線中，連上網路後會自動同步';
  else if (s.lastSyncAt) line = `已同步（上次同步 ${fmtFull(s.lastSyncAt)}）`;
  else line = '尚未同步';

  return (
    <section className="card">
      <h3>
        <span>
          ☁️ 雲端同步 <small className="muted-tag">{s.enabled ? '已開啟' : '未開啟'}</small>
        </span>
      </h3>
      {s.enabled ? (
        <>
          <p className="sync-line">{line}</p>
          {s.pending > 0 && s.status !== 'syncing' && <p className="hint">{s.pending} 筆變更等待上傳</p>}
          <div className="row-end wrap">
            <button className="btn" disabled={s.status === 'syncing'} onClick={() => syncNow()}>
              立即同步
            </button>
            <button
              className="btn ghost"
              onClick={() => {
                if (!confirm('這台裝置停止同步？資料仍會留在這台裝置，雲端資料不受影響。')) return;
                disableSync();
                toast('這台裝置已停止同步');
              }}
            >
              這台裝置停止同步
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="hint">
            開啟後，資料會同步到你的 Cloudflare，手機、電腦都看得到同一份；換手機也不怕資料不見。輸入你在 Cloudflare 設定的同步密碼（SYNC_TOKEN）。
          </p>
          <input type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="同步密碼" autoComplete="current-password" />
          <div className="row-end">
            <button className="btn primary" disabled={busy || !token.trim()} onClick={enable}>
              {busy ? '連線中…' : '開啟同步'}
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
        建議做法：在 Cloudflare 設定密鑰 ANTHROPIC_API_KEY，開啟雲端同步的裝置都能直接用，金鑰也不會留在手機上。
      </p>
      <p className="hint">
        沒開同步時，也可以在這裡填入只存在這台裝置的金鑰（到 platform.claude.com 申請，按用量計費，一張照片大約幾美分）。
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
  const st = useStoreState();
  const server = st.sync.enabled;
  const localBackups = useDocs('backups').sort((a, b) => b.createdAt - a.createdAt);
  const [remote, setRemote] = useState(null);
  const [err, setErr] = useState('');
  const fileRef = useRef();

  const refresh = useCallback(() => {
    if (!server) return;
    setErr('');
    listServerBackups()
      .then(setRemote)
      .catch((e) => setErr(e.message));
  }, [server]);
  useEffect(refresh, [refresh]);

  const backups = server ? remote || [] : localBackups;

  const backupNow = async () => {
    try {
      if (server) {
        await syncNow();
        await createServerBackup('手動備份');
        refresh();
      } else createBackup('手動備份');
      toast('已建立備份');
    } catch (e) {
      alert('備份失敗：' + e.message);
    }
  };

  const restore = async (b) => {
    if (!confirm(`把所有資料還原到 ${fmtTime(b.createdAt)} 的狀態？（目前狀態會先自動備份）`)) return;
    try {
      if (server) {
        await restoreServerBackup(b.id);
        refresh();
      } else await restoreBackup(b);
      toast('已還原');
    } catch (e) {
      alert('還原失敗：' + e.message);
    }
  };

  return (
    <section className="card">
      <h3>🛟 備份與還原</h3>
      <p className="hint">
        {server ? '備份存在 Cloudflare 伺服器，所有裝置共用。' : '備份存在這台裝置。'}
        每天自動備份一次（保留最近 30 份）。還原前會先自動備份目前的狀態，所以還原錯了也能再還原回來。
      </p>
      <div className="row-end wrap">
        <button className="btn" onClick={backupNow}>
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
      {err && <p className="error">{err}</p>}
      {server && remote === null && !err && <p className="hint">載入中…</p>}
      {!backups.length && (remote !== null || !server) && <p className="hint">還沒有備份。</p>}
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
            <button className="btn small" onClick={() => restore(b)}>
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
      <p className="hint center">減脂日記 v{__APP_VERSION__}</p>
    </div>
  );
}
