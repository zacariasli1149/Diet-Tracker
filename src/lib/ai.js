// 照片 → 食物份量與營養素估算（Claude 視覺模型）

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

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['items', 'notes'],
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'grams', 'carbs_g', 'fat_g', 'protein_g', 'confidence', 'assumption'],
        properties: {
          name: { type: 'string', description: '食物名稱（繁體中文）' },
          grams: { type: 'number', description: '估計可食用重量（公克，熟重）' },
          carbs_g: { type: 'number' },
          fat_g: { type: 'number' },
          protein_g: { type: 'number' },
          confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
          assumption: { type: 'string', description: '份量判斷依據與假設，例如烹調方式、用油量、參考物' },
        },
      },
    },
    notes: { type: 'string', description: '整體說明或建議使用者補充的資訊' },
  },
};

const SYSTEM = `你是一位專業的營養師，專門從餐點照片估算份量與三大營養素（碳水、脂肪、蛋白質）。
規則：
- 把照片中每一樣可分開的食物列成一個項目（例如白飯、雞腿、青菜分開），醬料/湯汁若明顯也列出。
- 以「熟重、可食用部分」估算公克數。利用餐具、碗盤、手、包裝等參考物推估大小。
- 營養素參考台灣衛福部食品營養成分資料庫或 USDA 的常見數值。
- 一定要把烹調用油、醬汁、勾芡等隱藏熱量算進去，並在 assumption 說明假設的用油量。
- 如果使用者有提供重量或內容的補充，請以使用者提供的為準。
- 如果有包裝營養標示可讀，請直接使用標示數值。
- 數值取到小數點後一位。不確定時給最可能的估計，並把 confidence 設為 low。`;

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
  const apiKey = getApiKey();
  if (!apiKey) throw new Error('請先到「設定」填入 Anthropic API Key');

  // SDK 按需載入，讓 App 首次開啟更快
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  // 個人使用：金鑰只存在這台裝置的瀏覽器，不會同步到雲端
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });

  let res;
  try {
    res = await client.beta.messages.create({
      model: 'claude-opus-5-5',
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
      system: SYSTEM,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: mediaType, data: base64 } },
            { type: 'text', text: hint?.trim() ? `補充資訊：${hint.trim()}` : '請分析這張餐點照片。' },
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
