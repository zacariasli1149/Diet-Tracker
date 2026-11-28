import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' 讓 GitHub Pages 子路徑也能正常載入
export default defineConfig({
  base: './',
  plugins: [react()],
});
