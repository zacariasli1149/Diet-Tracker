// 照片 → 食物份量與營養素估算（Claude 視覺模型）
// 開啟雲端同步時走 Cloudflare Worker（金鑰放在伺服器）；否則用這台裝置上的金鑰直接呼叫。
import { FOOD_SCHEMA, FOOD_SYSTEM, userText } from '../shared/foodPrompt';
import { api, syncEnabled } from './store';

const KEY = 'dt:anthropicKey';
export const getApiKey = () => {
  try {
    return localStorage.getItem(KEY) || '';
  } catch {
    return '';
  }
};
export const setApiKey = (k) => {
  try {
    if (k) localStorage.setItem(KEY, k.trim());
    else localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
};

// 壓縮圖片，避免上傳太大
export function resizeImage(file, maxSide = 1280, quality = 0.85) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      URL.revokeObjectURL(img.src);
      resolve({ dataUrl, base64: dataUrl.split(',')[1], mediaType: 'image/jpeg' });
    };
    img.onerror = () => reject(new Error('無法讀取這張圖片'));
    img.src = URL.createObjectURL(file);
  });
}

export async function analyzeFoodPhoto({ base64, mediaType, hint }) {
  if (syncEnabled()) {
    try {
      return (await api('/analyze', { base64, mediaType, hint })).result;
    } catch (e) {
      // 伺服器沒設定金鑰 → 改用這台裝置的金鑰
      if (e.code !== 'no_key' || !getApiKey()) throw e;
    }
  }
  return analyzeDirect({ base64, mediaType, hint });
}

async function analyzeDirect({ base64, mediaType, hint }) {
  const apiKey = getApiKey();
  if (!apiKey) throw new Error('尚未設定 AI 金鑰：請在 Cloudflare 設定 ANTHROPIC_API_KEY，或到「設定」填入這台裝置的金鑰');

  // SDK 按需載入，讓 App 首次開啟更快
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });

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
            { type: 'image', source: { type: 'base64', media_type: mediaType, data: base64 } },
            { type: 'text', text: userText(hint) },
          ],
        },
      ],
    });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new Error('API Key 無效，請到設定檢查');
    if (e instanceof Anthropic.PermissionDeniedError) throw new Error('這個 API Key 沒有權限使用此模型');
    if (e instanceof Anthropic.RateLimitError) throw new Error('請求太頻繁或額度不足，稍後再試');
    if (e instanceof Anthropic.APIConnectionError) throw new Error('連線失敗，請檢查網路');
    if (e instanceof Anthropic.APIError) throw new Error(`AI 服務錯誤（${e.status}）：${e.message}`);
    throw e;
  }

  if (res.stop_reason === 'refusal') throw new Error('AI 無法分析這張照片，請換一張或手動輸入');
  if (res.stop_reason === 'max_tokens') throw new Error('回應被截斷，請再試一次');

  const text = res.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('');
  try {
    return JSON.parse(text);
  } catch {
    throw new Error('AI 回傳格式錯誤，請再試一次');
  }
}
