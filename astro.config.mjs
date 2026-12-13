import { defineConfig } from 'astro/config';
import { unified } from '@astrojs/markdown-remark';
import remarkMedia from './scripts/remark-media.mjs';
import remarkMath from 'remark-math';
import remarkKatex from './scripts/remark-katex.mjs';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  site: 'https://mori-kamiyama.github.io',
  output: 'static',
  markdown: { processor: unified({ remarkPlugins: [remarkMath, remarkKatex, remarkMedia] }) },
  trailingSlash: 'always',
  integrations: [sitemap({ filter: page => !['/404/', '/404.html', '/1/'].includes(new URL(page).pathname) })],
});
