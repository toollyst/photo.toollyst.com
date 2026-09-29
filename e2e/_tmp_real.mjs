import { chromium } from '@playwright/test';

const [file, shot, tool] = process.argv.slice(2);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.on(
  'console',
  (m) =>
    ['error', 'warning'].includes(m.type()) &&
    console.log('console', m.type(), m.text().slice(0, 200)),
);
page.on('worker', (w) =>
  w.on('console', (m) =>
    console.log('worker console', m.type(), m.text().slice(0, 200)),
  ),
);
await page.addInitScript(() => localStorage.setItem('toollyst:tour', 'seen'));
await page.goto(`http://localhost:4199/tools/${tool}`);
const [chooser] = await Promise.all([
  page.waitForEvent('filechooser'),
  page.getByRole('button', { name: 'Choose photo' }).click(),
]);
const t = Date.now();
await chooser.setFiles(file);
const canvas = page.getByRole('region', { name: 'Canvas', exact: true });
await page.waitForTimeout(300);
for (let i = 0; i < 120; i++) {
  const text = await canvas.innerText();
  if (i % 4 === 0)
    console.log(Date.now() - t, 'ms', text.split('\n').slice(0, 3).join(' | '));
  if (!/Recalculating|Loading the|Finding the/.test(text)) break;
  await page.waitForTimeout(250);
}
console.log('done in', Date.now() - t, 'ms');
await page
  .getByRole('region', { name: 'Steps', exact: true })
  .getByRole('button', { name: /^Output/ })
  .click();
await page.waitForTimeout(500);
await page.screenshot({ path: shot });
await browser.close();
