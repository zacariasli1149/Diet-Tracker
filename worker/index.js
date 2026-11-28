// Cloudflare Worker：提供靜態網頁 + /api（同步、備份、照片分析）
// 資料存在 Durable Object 內建的 SQLite，不需要另外建立資料庫。
import { DurableObject } from 'cloudflare:workers';
import Anthropic from '@anthropic-ai/sdk';
import { FOOD_SCHEMA, FOOD_SYSTEM, userText } from '../src/shared/foodPrompt.js';

const SYNC_COLLS = ['foods', 'logs', 'meta'];
const PAGE = 500;
const KEEP_SNAPSHOTS = 30;
const MAX_SNAPSHOT = 1_800_000;

export class SyncStore extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS docs (
      coll TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL,
      updated_at INTEGER NOT NULL, seq INTEGER NOT NULL, PRIMARY KEY (coll, id))`);
    this.sql.exec('CREATE INDEX IF NOT EXISTS docs_seq ON docs (seq)');
    this.sql.exec(`CREATE TABLE IF NOT EXISTS snapshots (
      id INTEGER PRIMARY KEY AUTOINCREMENT, created_at INTEGER NOT NULL,
      reason TEXT, counts TEXT, logs_since TEXT, data TEXT NOT NULL)`);
    this.sql.exec('CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT)');
  }

  bumpSeq() {
    const row = this.sql.exec("SELECT v FROM kv WHERE k = 'seq'").toArray()[0];
    const next = (row ? Number(row.v) : 0) + 1;
    this.sql.exec("INSERT OR REPLACE INTO kv (k, v) VALUES ('seq', ?)", String(next));
    return next;
  }

  writeDoc(coll, doc) {
    this.sql.exec(
      'INSERT OR REPLACE INTO docs (coll, id, data, updated_at, seq) VALUES (?, ?, ?, ?, ?)',
      coll,
      doc.id,
      JSON.stringify(doc),
      doc.updatedAt || 0,
      this.bumpSeq(),
    );
  }

  // 推上來的變更：較新的才寫入（last-write-wins）；回傳 since 之後的所有變更
  sync(since, changes) {
    const result = this.ctx.storage.transactionSync(() => {
      for (const { coll, doc } of changes) {
        if (!SYNC_COLLS.includes(coll) || !doc?.id) continue;
        const row = this.sql.exec('SELECT updated_at FROM docs WHERE coll = ? AND id = ?', coll, doc.id).toArray()[0];
        if (row && row.updated_at > (doc.updatedAt || 0)) continue;
        this.writeDoc(coll, doc);
      }
      const rows = this.sql
        .exec('SELECT coll, data, seq FROM docs WHERE seq > ? ORDER BY seq LIMIT ?', since, PAGE)
        .toArray();
      const maxRow = this.sql.exec("SELECT v FROM kv WHERE k = 'seq'").toArray()[0];
      return {
        docs: rows.map((r) => ({ coll: r.coll, doc: JSON.parse(r.data) })),
        seq: rows.length ? rows[rows.length - 1].seq : maxRow ? Number(maxRow.v) : 0,
        more: rows.length === PAGE,
      };
    });
    this.maybeDailySnapshot();
    return result;
  }

  // ---------- 備份快照 ----------
  liveDocs(coll) {
    return this.sql
      .exec('SELECT data FROM docs WHERE coll = ?', coll)
      .toArray()
      .map((r) => JSON.parse(r.data))
      .filter((d) => !d.purged);
  }

  createSnapshot(reason = '手動備份') {
    const data = {};
    for (const c of SYNC_COLLS) data[c] = this.liveDocs(c);
    data.logs = data.logs.map(({ thumb, ...rest }) => rest);
    if (!data.foods.length && !data.logs.length && !data.meta.length) return null;
    let logsSince = null;
    let json = JSON.stringify(data);
    for (const days of [365, 180, 90, 30]) {
      if (json.length <= MAX_SNAPSHOT) break;
      const d = new Date(Date.now() - days * 86400000);
      logsSince = d.toISOString().slice(0, 10);
      data.logs = data.logs.filter((l) => l.date >= logsSince);
      json = JSON.stringify(data);
    }
    const counts = {
      foods: data.foods.filter((d) => !d.deletedAt).length,
      logs: data.logs.filter((d) => !d.deletedAt).length,
    };
    this.sql.exec(
      'INSERT INTO snapshots (created_at, reason, counts, logs_since, data) VALUES (?, ?, ?, ?, ?)',
      Date.now(),
      reason,
      JSON.stringify(counts),
      logsSince,
      json,
    );
    this.sql.exec(
      'DELETE FROM snapshots WHERE id NOT IN (SELECT id FROM snapshots ORDER BY created_at DESC LIMIT ?)',
      KEEP_SNAPSHOTS,
    );
    return true;
  }

  maybeDailySnapshot() {
    const last = this.sql.exec('SELECT MAX(created_at) AS t FROM snapshots').toArray()[0];
    if (!last?.t || Date.now() - last.t > 86400000) this.createSnapshot('每日自動備份');
  }

  listSnapshots() {
    return this.sql
      .exec('SELECT id, created_at, reason, counts, logs_since, length(data) AS size FROM snapshots ORDER BY created_at DESC')
      .toArray()
      .map((r) => ({
        id: r.id,
        createdAt: r.created_at,
        reason: r.reason,
        counts: JSON.parse(r.counts || '{}'),
        logsSince: r.logs_since,
        size: r.size,
      }));
  }

  // 還原：先備份目前狀態；快照內的資料寫回，快照沒有的改成軟刪除
  restoreSnapshot(id) {
    const row = this.sql.exec('SELECT data, logs_since FROM snapshots WHERE id = ?', id).toArray()[0];
    if (!row) throw new Error('找不到這份備份');
    this.createSnapshot('還原前自動備份');
    const snap = JSON.parse(row.data);
    const now = Date.now();
    let n = 0;
    this.ctx.storage.transactionSync(() => {
      for (const c of SYNC_COLLS) {
        const current = new Map(this.liveDocs(c).map((d) => [d.id, d]));
        const ids = new Set();
        for (const d of snap[c] || []) {
          ids.add(d.id);
          const cur = current.get(d.id);
          this.writeDoc(c, { ...d, thumb: d.thumb ?? cur?.thumb, updatedAt: now });
          n++;
        }
        for (const cur of current.values()) {
          if (ids.has(cur.id) || cur.deletedAt) continue;
          if (c === 'logs' && row.logs_since && cur.date < row.logs_since) continue;
          this.writeDoc(c, { ...cur, deletedAt: now, updatedAt: now });
          n++;
        }
      }
    });
    return n;
  }
}

// ---------- HTTP ----------
const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

async function tokenOk(request, env) {
  const got = (request.headers.get('Authorization') || '').replace(/^Bearer /, '');
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(got)),
    crypto.subtle.digest('SHA-256', enc.encode(env.SYNC_TOKEN)),
  ]);
  return crypto.subtle.timingSafeEqual(a, b);
}

async function analyze(env, body) {
  if (!env.ANTHROPIC_API_KEY) return json({ error: '伺服器尚未設定 ANTHROPIC_API_KEY', code: 'no_key' }, 501);
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  let res;
  try {
    res = await client.beta.messages.create({
      model: 'claude-opus-5-5',
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: FOOD_SCHEMA } },
      system: FOOD_SYSTEM,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: body.mediaType, data: body.base64 } },
            { type: 'text', text: userText(body.hint) },
          ],
        },
      ],
    });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) return json({ error: '伺服器上的 API Key 無效' }, 502);
    if (e instanceof Anthropic.RateLimitError) return json({ error: '請求太頻繁或額度不足，稍後再試' }, 429);
    if (e instanceof Anthropic.APIError) return json({ error: `AI 服務錯誤（${e.status}）` }, 502);
    throw e;
  }
  if (res.stop_reason === 'refusal') return json({ error: 'AI 無法分析這張照片，請換一張或手動輸入' }, 422);
  if (res.stop_reason === 'max_tokens') return json({ error: '回應被截斷，請再試一次' }, 502);
  const text = res.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('');
  try {
    return json({ result: JSON.parse(text) });
  } catch {
    return json({ error: 'AI 回傳格式錯誤，請再試一次' }, 502);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);

    if (!env.SYNC_TOKEN) return json({ error: '伺服器尚未設定 SYNC_TOKEN', code: 'not_configured' }, 503);
    if (!(await tokenOk(request, env))) return json({ error: '同步密碼錯誤', code: 'bad_token' }, 401);

    const store = env.SYNC.get(env.SYNC.idFromName('main'));
    const body = request.method === 'POST' ? await request.json().catch(() => ({})) : {};
    const path = url.pathname.slice(4);

    try {
      if (path === '/ping') return json({ ok: true, ai: !!env.ANTHROPIC_API_KEY });
      if (path === '/sync' && request.method === 'POST')
        return json(await store.sync(Number(body.since) || 0, Array.isArray(body.changes) ? body.changes : []));
      if (path === '/backups' && request.method === 'GET') return json({ backups: await store.listSnapshots() });
      if (path === '/backups' && request.method === 'POST')
        return json({ ok: !!(await store.createSnapshot(String(body.reason || '手動備份').slice(0, 40))) });
      if (path === '/restore' && request.method === 'POST') return json({ changed: await store.restoreSnapshot(Number(body.id)) });
      if (path === '/analyze' && request.method === 'POST') return analyze(env, body);
      return json({ error: 'not found' }, 404);
    } catch (e) {
      return json({ error: e.message || String(e) }, 500);
    }
  },
};
