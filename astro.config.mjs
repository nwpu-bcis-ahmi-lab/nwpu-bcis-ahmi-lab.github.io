// @ts-check
import { defineConfig } from 'astro/config';
import tailwind from '@astrojs/tailwind';
import labAssets from './integrations/lab-assets.mjs';

export default defineConfig({
  // 网站地址，用于生成分享封面图等绝对地址；由部署工作流按仓库名或 SITE_URL 变量给出（.github/workflows/deploy.yml）
  site: process.env.SITE_URL || undefined,
  output: 'static',
  integrations: [tailwind({ applyBaseStyles: false }), labAssets()],
  build: { format: 'directory' },
});
