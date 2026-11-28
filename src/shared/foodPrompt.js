// 照片營養估算的提示詞與輸出格式（前端與 Cloudflare Worker 共用）
export const FOOD_SCHEMA = {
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

export const FOOD_SYSTEM = `你是一位專業的營養師，專門從餐點照片估算份量與三大營養素（碳水、脂肪、蛋白質）。
規則：
- 把照片中每一樣可分開的食物列成一個項目（例如白飯、雞腿、青菜分開），醬料/湯汁若明顯也列出。
- 以「熟重、可食用部分」估算公克數。利用餐具、碗盤、手、包裝等參考物推估大小。
- 營養素參考台灣衛福部食品營養成分資料庫或 USDA 的常見數值。
- 一定要把烹調用油、醬汁、勾芡等隱藏熱量算進去，並在 assumption 說明假設的用油量。
- 如果使用者有提供重量或內容的補充，請以使用者提供的為準。
- 如果有包裝營養標示可讀，請直接使用標示數值。
- 數值取到小數點後一位。不確定時給最可能的估計，並把 confidence 設為 low。`;

export const userText = (hint) => (hint?.trim() ? `補充資訊：${hint.trim()}` : '請分析這張餐點照片。');
