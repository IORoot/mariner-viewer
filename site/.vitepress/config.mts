import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitepress';
import { mariner } from './mariner.mts';

// The path GitHub Pages serves the site from.
const base = '/mariner-viewer/';

// The versions this project runs, shown beside the title on every page.
const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
const marinerJs = pkg.dependencies?.['mariner-js'] ?? pkg.devDependencies['mariner-js'];
const versions = `Viewer ${pkg.version} · Mariner.js ${marinerJs}`;

export default defineConfig({
  base,
  title: 'Mariner Viewer',
  description: 'Show a Mariner diagram file on any web page with one script',
  srcExclude: ['README.md'],
  cleanUrls: true,
  lastUpdated: true,
  appearance: 'dark',
  head: [
    ['style', {}, '.versions{display:block;width:max-content;padding:0 7px;border:1px solid var(--vp-c-divider);border-radius:999px;font-size:10px;line-height:14px;font-weight:500;color:var(--vp-c-text-2)}'],
    ['link', { rel: 'icon', href: `${base}favicon.svg`, type: 'image/svg+xml' }],
    ['link', { rel: 'icon', href: `${base}favicon-32.png`, type: 'image/png', sizes: '32x32' }],
    // Draws the live diagrams on the pages.
    ['script', { src: `${base}mariner-viewer.js`, defer: '' }],
  ],
  vue: { template: { compilerOptions: { isCustomElement: (tag) => tag === 'mariner-viewer' } } },
  markdown: { languages: [mariner] },
  themeConfig: {
    siteTitle: `Mariner Viewer <span class="versions">${versions}</span>`,
    logo: { light: '/logo.svg', dark: '/logo-dark.svg', alt: '' },
    search: { provider: 'local' },
    outline: [2, 3],
    nav: [
      { text: 'Quick start', link: '/quick-start' },
      { text: 'Reference', link: '/reference' },
      { text: 'Changelog', link: '/changelog' },
      { text: 'Mariner docs', link: 'https://ioroot.github.io/mariner-docs/' },
    ],
    sidebar: [
      { text: 'Quick start', link: '/quick-start' },
      { text: 'Looking around a diagram', link: '/looking-around' },
      { text: 'Update a diagram without a reload', link: '/watch' },
      { text: 'Fix a diagram that does not show', link: '/troubleshooting' },
      { text: 'Reference', link: '/reference' },
      { text: 'Architecture', link: '/architecture' },
      { text: 'Changelog', link: '/changelog' },
    ],
    socialLinks: [{ icon: 'github', link: 'https://github.com/IORoot/mariner-viewer' }],
  },
});
