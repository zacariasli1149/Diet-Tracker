import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { initStore } from './lib/store';
import '@fontsource-variable/inter/wght.css';
import '@fontsource-variable/inter/wght-italic.css';
import './styles.css';

// 已移除拍照分析：清掉舊版存在這台裝置上的 AI 金鑰
try {
  localStorage.removeItem('dt:anthropicKey');
} catch {
  /* ignore */
}

initStore();
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
