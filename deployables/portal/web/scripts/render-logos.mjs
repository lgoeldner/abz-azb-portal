// Run with node scripts/render-logos.mjs from the web directory after changing public/favicon.svg.
import { readFile, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const source = await readFile('public/favicon.svg', 'utf8');
await writeFile('../../../ops/ansible/roles/edge/files/construction/favicon.svg', source);
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  for (const [env, accent] of Object.entries({
    prod: '#d41f2b',
    test: '#f5b301',
    dev: '#6d28d9',
    preview: '#c2410c',
  })) {
    const svg = source.replace('#d41f2b', accent);
    if (env !== 'prod') await writeFile(`public/favicon-${env}.svg`, svg);
    await page.setContent(`<style>body{margin:0}svg{display:block;width:96px;height:96px}</style>${svg}`);
    await page.locator('svg').screenshot({ path: `public/mail-logo-${env}.png`, omitBackground: true });
    if (env === 'prod') {
      // Keep the entire tilted calendar inside Google's circular avatar crop.
      await page.setViewportSize({ width: 120, height: 120 });
      await page.addStyleTag({ content: 'body{padding:10px;background:white}svg{width:100px;height:100px}' });
      await page.screenshot({ path: '../../../docs/google-auth-logo.png' });
    }
  }
} finally {
  await browser.close();
}
