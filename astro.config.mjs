import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';
import { buildSitemapLastmodMap } from './scripts/sitemap-lastmod.mjs';
import { resolveSiteUrl } from './scripts/site-url.mjs';
import { remarkSiteTokens } from './src/lib/site-tokens.ts';

const siteUrl = resolveSiteUrl();
const lastmodByPath = await buildSitemapLastmodMap(new URL('./src/content/', import.meta.url));

// https://astro.build/config
export default defineConfig({
  site: siteUrl,
  trailingSlash: 'always',
  build: {
    format: 'directory',
  },
  markdown: {
    remarkPlugins: [remarkSiteTokens],
  },
  integrations: [
    sitemap({
      filter: (page) => !page.endsWith('/404.html'),
      serialize(item) {
        const pathname = new URL(item.url).pathname;
        const lastmod = lastmodByPath.get(pathname);
        return lastmod ? { ...item, lastmod } : item;
      },
    }),
  ],
  vite: {
    plugins: [tailwindcss()],
  },
});
