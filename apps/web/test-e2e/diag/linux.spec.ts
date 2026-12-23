import type { Page } from '@playwright/test';
import {
  addLayer,
  box,
  colorsAt,
  newCanvas,
  paste,
  photos,
  start,
} from '../engine/agent';
import { callTool, openWithPicker, photo, test, ui } from '../fixtures';

/* E-03's diagnosis, on the runner only; gone once read. */

const say = (what: string, value: unknown) =>
  console.log(`DIAG ${what} ${JSON.stringify(value)}`);

async function fontsOf(page: Page, selector: string) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');
  const { root } = await cdp.send('DOM.getDocument');
  const { nodeIds } = await cdp.send('DOM.querySelectorAll', {
    nodeId: root.nodeId,
    selector,
  });
  const out: unknown[] = [];
  for (const nodeId of nodeIds.slice(0, 40)) {
    const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
    out.push(
      fonts
        .map(
          (f) => `${f.familyName}${f.isCustomFont ? '*' : ''}:${f.glyphCount}`,
        )
        .join('+'),
    );
  }
  return out;
}

for (const [width, height] of [
  [1280, 640],
  [1920, 640],
  [1024, 640],
])
  test(`site ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto(
      `http://localhost:${Number(process.env.E2E_PORT ?? 4173) + 1}/`,
    );
    await page.evaluate(() => document.fonts.ready);
    say(
      `site ${width}`,
      await page.evaluate(() => {
        const root = document.querySelector('#app');
        const out: string[] = [];
        const walk = (node: Element, depth: number) => {
          const r = node.getBoundingClientRect();
          const s = getComputedStyle(node);
          out.push(
            `${' '.repeat(depth)}${node.tagName} ${Math.round(r.x)},${r.y.toFixed(1)} ${r.width.toFixed(1)}x${r.height.toFixed(1)} ${s.fontSize}/${s.lineHeight} ${(node.children.length ? '' : (node.textContent ?? '')).slice(0, 30)}`,
          );
          if (depth < 7)
            for (const child of node.children) walk(child, depth + 1);
        };
        if (root) walk(root, 0);
        return {
          faces: [...document.fonts]
            .map((f) => `${f.family} ${f.weight} ${f.status}`)
            .filter((f) => f.endsWith('loaded')),
          out,
        };
      }),
    );
    say(
      'fonts',
      await fontsOf(page, '#app h1, #app p, #app button, #app li, #app span'),
    );
  });

test('caption', async ({ page }) => {
  await start(page);
  const wide = await newCanvas(page, 600, 400, '#ff0000', 'Wide');
  const tall = await newCanvas(page, 400, 600, '#0000ff', 'Tall');
  const result = await callTool(
    page,
    'print_photos',
    {
      photoIds: [wide, tall],
      template: null,
      settings: {
        page: { width: 4, height: 2, unit: 'in' },
        ppi: 100,
        margins: { top: 0, right: 0, bottom: 0, left: 0 },
        columns: 2,
        rows: 1,
        spacing: { x: 0, y: 0 },
        format: 'jpeg',
        fit: 'fit',
        caption: { text: '{name}', size: 20, color: '#000000' },
      },
      save: null,
    },
    'ask',
  );
  const [file] = result.content as unknown as { resource?: { blob: string } }[];
  say(
    'caption rows (darkest red per row, x 0-200)',
    await page.evaluate(async (blob) => {
      const bytes = Uint8Array.from(atob(blob), (c) => c.charCodeAt(0));
      const picture = await createImageBitmap(new Blob([bytes]));
      const canvas = new OffscreenCanvas(picture.width, picture.height);
      const context = canvas.getContext(
        '2d',
      ) as OffscreenCanvasRenderingContext2D;
      context.drawImage(picture, 0, 0);
      const { data } = context.getImageData(0, 0, 200, picture.height);
      const rows: string[] = [];
      for (let y = 140; y < picture.height; y++) {
        let least = 255,
          at = 0,
          count = 0;
        for (let x = 0; x < 200; x++) {
          const v = data[(y * 200 + x) * 4];
          if (v < 128) count++;
          if (v < least) {
            least = v;
            at = x;
          }
        }
        rows.push(`${y}:${least}@${at}/${count}`);
      }
      return rows;
    }, file.resource?.blob ?? ''),
  );
});

test('text right', async ({ page }) => {
  await start(page);
  await newCanvas(page, 400, 100, '#ffffff');
  for (const align of ['left', 'right']) {
    const made = await addLayer(page, 'layer:text', {
      text: 'LABEL',
      color: '#000000',
      position: 'free',
      fit: 'fill',
      align,
      letterSpacing: 30,
      placement: box(0.1, 0.4, 0.8, 0.2),
    });
    const rows: unknown[] = [];
    for (let y = 40; y < 60; y += 2) {
      const xs = Array.from({ length: 400 }, (_, x) => x);
      const colors = await colorsAt(
        page,
        xs.map((x): [number, number] => [(x + 0.5) / 400, (y + 0.5) / 100]),
      );
      const inked = xs.filter((_, i) => colors[i][0] < 128);
      rows.push([y, inked[0], inked.at(-1)]);
    }
    say(`text ${align}`, rows);
    await callTool(page, 'undo', { photoId: null, redo: false }, 'auto');
    void made;
  }
  say(
    'canvas fonts',
    await page.evaluate(() => {
      const context = new OffscreenCanvas(10, 10).getContext(
        '2d',
      ) as OffscreenCanvasRenderingContext2D;
      return [
        'system-ui',
        'sans-serif',
        'Roboto',
        'Arial',
        'Helvetica',
        '"Segoe UI"',
        'serif',
        '"DejaVu Sans"',
        '"Noto Sans"',
        'Inter',
        '"Open Sans"',
        'Lato',
        'Ubuntu',
        '"WenQuanYi Zen Hei"',
        '"Liberation Sans"',
      ].map((family) => {
        context.font = `100px ${family}`;
        return `${family}=${context.measureText('LABEL').width.toFixed(2)}`;
      });
    }),
  );
});

test('bake paste', async ({ page }) => {
  const heard: string[] = [];
  page.on('console', (m) => heard.push(`${m.type()}: ${m.text()}`));
  page.on('pageerror', (e) => heard.push(`error: ${e.message}`));
  page.on('requestfailed', (r) => heard.push(`failed: ${r.url()}`));
  await start(page);
  await newCanvas(page, 400, 300, '#ffffff', 'poster');
  const add = (fill: string, x: number) =>
    addLayer(page, 'layer:shape', {
      shape: 'rect',
      fill,
      placement: box(x, 0.1, 0.4, 0.4),
    });
  const a = await add('#ff0000', 0.1);
  const b = await add('#0000ff', 0.4);
  await callTool(
    page,
    'layer',
    {
      photoId: null,
      id: b.stepId,
      action: 'merge',
      with: [a.stepId],
      frame: null,
      name: null,
      locked: null,
    },
    'auto',
  ).then((r) => say('merge', r.text.slice(0, 200)));
  const project = await callTool(
    page,
    'export',
    { photoId: null, saveFor: 'original', format: 'project' },
    'ask',
  );
  const [file] = project.content as unknown as {
    resource?: { blob: string };
  }[];
  const buffer = Buffer.from(file.resource?.blob ?? '', 'base64');
  say('project', {
    bytes: buffer.length,
    head: buffer.subarray(0, 60).toString('latin1'),
  });
  await callTool(page, 'close_photo', { photoId: null }, 'auto');
  await page.evaluate(() => {
    document.addEventListener('paste', (event) => {
      console.log(
        `paste files=${[...(event.clipboardData?.files ?? [])].map((f) => `${f.name}|${f.type}|${f.size}`).join(',')} items=${event.clipboardData?.items.length} prevented=${event.defaultPrevented}`,
      );
    });
  });
  const from = Date.now();
  await paste(page, [{ name: 'poster.toollyst', mimeType: '', buffer }]);
  for (const wait of [200, 800, 2000, 4000, 8000, 15000]) {
    await page.waitForTimeout(wait);
    const open = await photos(page);
    say(`after ${Date.now() - from}`, {
      open: open.length,
      toasts: await page.locator('[data-slot=toast]').allInnerTexts(),
      dialogs: await page.getByRole('dialog').allInnerTexts(),
      url: page.url(),
    });
    if (open.length) break;
  }
  say('heard', heard);
});

test('settings width', async ({ page }) => {
  await page.goto('/');
  await openWithPicker(page, [photo('kept.png', 640, 400)]);
  await page.keyboard.press('t');
  await page.waitForTimeout(1500);
  await ui(page).homeButton.click();
  await page.evaluate(() => {
    const seen: string[] = [];
    (window as unknown as { seen: string[] }).seen = seen;
    const from = performance.now();
    const tick = () => {
      const label = document.querySelector('label[for=settings-keep-work]');
      const dialog =
        document.querySelector('[role=dialog][data-open]') ??
        label?.closest('[role=dialog]');
      if (dialog) {
        const range = document.createRange();
        if (label) range.selectNodeContents(label);
        const line = `dialog ${dialog.getBoundingClientRect().width.toFixed(0)} label ${label?.getBoundingClientRect().width.toFixed(0)} text ${range.getBoundingClientRect().width.toFixed(0)} ${label?.textContent}`;
        if (!seen.at(-1)?.endsWith(line))
          seen.push(`${(performance.now() - from).toFixed(0)} ${line}`);
      }
      if (performance.now() - from < 8000) requestAnimationFrame(tick);
    };
    tick();
  });
  await ui(page).home.getByRole('button', { name: 'Settings' }).click();
  await page
    .getByRole('dialog', { name: 'Settings' })
    .getByRole('tab', { name: /^Your work/ })
    .click();
  await page.waitForTimeout(3000);
  say(
    'settings',
    await page.evaluate(() => (window as unknown as { seen: string[] }).seen),
  );
});
