import {
  cubeFile,
  dragFiles,
  expect,
  expectNoHorizontalOverflow,
  INVERT_CUBE,
  LONG_NAME,
  openWithPicker,
  outputPixels,
  outputSettings,
  photo,
  solidPhoto,
  test,
  ui,
} from './fixtures';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('a tool renders in the worker and its form updates the output', async ({
  page,
}) => {
  const { toolsPanel, stepsPanel, settingsPanel, canvas } = ui(page);
  await openWithPicker(page, [photo('photo.png', 320, 200)]);
  await toolsPanel.getByRole('button', { name: 'Resize Image' }).click();

  // A canvas step: no layer row; its settings open in Properties.
  await expect(stepsPanel.getByRole('listitem')).toHaveText([/^Background/]);
  await expect(settingsPanel).toContainText('Resize Image settings');

  // Default is 50%.
  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  await expect(canvas).toContainText('160×100');

  const scale = settingsPanel.getByRole('spinbutton');
  await settingsPanel.getByRole('button', { name: /^Resize Image/ }).click();
  await settingsPanel.getByRole('spinbutton').first().fill('25');
  await expect(scale.first()).toHaveValue('25');
  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  await expect(canvas).toContainText('80×50');
});

test('fields show and hide with the options they depend on', async ({
  page,
}) => {
  const { toolsPanel, settingsPanel } = ui(page);
  await openWithPicker(page, [photo()]);
  await toolsPanel.getByRole('button', { name: 'Resize Image' }).click();
  await expect(settingsPanel.getByText('Scale', { exact: true })).toBeVisible();
  await settingsPanel
    .getByRole('combobox', { name: 'Resize by' })
    .selectOption('Exact size');
  await expect(settingsPanel.getByText('Scale', { exact: true })).toBeHidden();
  await expect(settingsPanel.getByText('Fill', { exact: true })).toBeVisible();
});

test('crop shows a frame on the canvas that moves with the keyboard', async ({
  page,
}) => {
  const { toolsPanel, settingsPanel, stepsPanel, canvas } = ui(page);
  await openWithPicker(page, [photo('photo.png', 320, 200)]);
  await toolsPanel.getByRole('button', { name: 'Crop Image' }).click();
  await settingsPanel
    .getByRole('combobox', { name: 'Aspect ratio' })
    .selectOption('1:1');

  const frame = canvas.getByRole('button', { name: /Crop Image frame/ });
  await expect(frame).toBeVisible();
  await frame.focus();
  await page.keyboard.press('ArrowLeft');

  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  await expect(canvas).toContainText('200×200');
});

test('undo removes an added tool and redo brings it back', async ({ page }) => {
  const { toolsPanel, stepsPanel } = ui(page);
  await openWithPicker(page, [photo()]);
  await toolsPanel.getByRole('button', { name: 'Sharpen Image' }).click();
  await expect(stepsPanel).toContainText('Sharpen Image');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(stepsPanel).not.toContainText('Sharpen Image');
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(stepsPanel).toContainText('Sharpen Image');
});

test('each step row bypasses and removes its own step', async ({ page }) => {
  const { toolsPanel, stepsPanel } = ui(page);
  await openWithPicker(page, [photo()]);
  await toolsPanel.getByRole('button', { name: 'Sharpen Image' }).click();
  // Off it, so the next tool is a layer of its own rather than on it.
  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  await toolsPanel
    .getByRole('button', { name: 'Black & White', exact: true })
    .click();
  // Moving is by dragging, so the window header holds only adding and saving.
  await expect(stepsPanel.locator('header').getByRole('button')).toHaveText([
    '',
    '',
    '',
  ]);
  for (const name of ['Save as recipe', 'Add layer', 'Add a tool']) {
    await expect(
      stepsPanel.locator('header').getByRole('button', { name }),
    ).toBeVisible();
  }

  const bw = stepsPanel
    .getByRole('listitem')
    .filter({ hasText: 'Black & White' });
  await bw.hover();
  await bw.getByRole('button', { name: 'Hide Black & White' }).click();
  await expect(bw).toContainText('hidden');
  // A bypassed row keeps its switch in view.
  await page.mouse.move(0, 0);
  const turnOn = bw.getByRole('button', {
    name: 'Show Black & White',
  });
  await expect(turnOn).toBeVisible();
  await turnOn.click();
  await expect(bw).not.toContainText('hidden');

  const sharpen = stepsPanel
    .getByRole('listitem')
    .filter({ hasText: 'Sharpen Image' });
  await sharpen.hover();
  await sharpen.getByRole('button', { name: 'Remove Sharpen Image' }).click();
  await expect(stepsPanel).not.toContainText('Sharpen Image');
  await expect(stepsPanel).toContainText('Black & White');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(stepsPanel).toContainText('Sharpen Image');
});

test('lab mode lists engine layers and every layer prop', async ({ page }) => {
  const { toolsPanel, settingsPanel } = ui(page);
  await page.goto('/?lab');
  await expect(toolsPanel).toContainText('Engine layers · lab');
  await openWithPicker(page, [photo()]);
  await toolsPanel
    .getByRole('button', { name: 'Adjust Light & Color' })
    .click();
  await expect(
    settingsPanel.getByRole('region', { name: 'Layers (lab)' }),
  ).toContainText('Blend mode');
  await page.goto('/?lab=0');
  await expect(toolsPanel).not.toContainText('Engine layers · lab');
});

test('region tools show a frame only when working on part of the photo', async ({
  page,
}) => {
  const { toolsPanel, settingsPanel, canvas } = ui(page);
  await openWithPicker(page, [photo('photo.png', 320, 200)]);
  await toolsPanel.getByRole('button', { name: 'Blur Image' }).click();
  const frame = canvas.getByRole('button', { name: /Blur Image frame/ });
  await expect(frame).toBeHidden();
  await settingsPanel
    .getByRole('button', { name: 'Inside', exact: true })
    .click();
  await expect(frame).toBeVisible();
});

test('text tools write what is typed into the form', async ({ page }) => {
  const { toolsPanel, settingsPanel, stepsPanel } = ui(page);
  await openWithPicker(page, [photo()]);
  await toolsPanel.getByRole('button', { name: 'Meme Generator' }).click();
  const top = settingsPanel.getByRole('textbox', { name: 'Top text' });
  await top.fill('When the build passes');
  await expect(stepsPanel).toContainText('When the build passes');
});

test('unlisted variants stay out of the tool list but keep their page', async ({
  page,
}) => {
  const { toolsPanel } = ui(page);
  await expect(
    toolsPanel.getByRole('button', { name: 'Convert Image' }),
  ).toBeVisible();
  await expect(
    toolsPanel.getByRole('button', { name: 'PNG to JPG' }),
  ).toHaveCount(0);
  const response = await page.goto('/tools/png-to-jpg');
  expect(response?.status()).toBe(200);
});

test('a collage fills its spots with the other open photos', async ({
  page,
}) => {
  const { toolsPanel, settingsPanel, stepsPanel, canvas } = ui(page);
  await openWithPicker(page, [
    photo('a.png', 200, 200),
    photo('b.png', 200, 200),
    photo('c.png', 200, 200),
  ]);
  await toolsPanel.getByRole('button', { name: 'Photo Collage' }).click();
  await expect(
    settingsPanel.getByRole('combobox', { name: /^Photos \d/ }),
  ).toHaveCount(2);
  // 2 × 2 grid of squares, 2400 px wide.
  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  await expect(canvas).toContainText('2400×2400');
});

test('merging keeps each photo whole at a shared height', async ({ page }) => {
  const { toolsPanel, stepsPanel, canvas } = ui(page);
  await openWithPicker(page, [
    photo('wide.png', 200, 100),
    photo('square.png', 100, 100),
  ]);
  await toolsPanel.getByRole('button', { name: 'Merge Images' }).click();
  // Aspects 1 + 2 share 2400 px, so the height is 800.
  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  await expect(canvas).toContainText('2400×800');
});

test('a carousel saves numbered slides as a ZIP', async ({ page }) => {
  const { toolsPanel, settingsPanel, stepsPanel } = ui(page);
  await openWithPicker(page, [photo('pano.png', 600, 200)]);
  await toolsPanel.getByRole('button', { name: 'Carousel Splitter' }).click();
  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  const tiles = settingsPanel.getByRole('region', { name: 'Split images' });
  await expect(tiles).toContainText('3 images, in order');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    tiles.getByRole('button', { name: 'Download all (ZIP)' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('pano.zip');
});

test('a merge redraws when a photo it uses changes', async ({ page }) => {
  const { toolsPanel, settingsPanel, stepsPanel, canvas, tabs } = ui(page);
  await openWithPicker(page, [
    photo('wide.png', 200, 100),
    photo('square.png', 100, 100),
  ]);
  await toolsPanel.getByRole('button', { name: 'Merge Images' }).click();
  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  await expect(canvas).toContainText('2400×800');

  // Crop the wide photo to a square: the merge becomes two squares.
  await tabs.filter({ hasText: 'wide.png' }).click();
  await toolsPanel.getByRole('button', { name: 'Crop Image' }).click();
  await settingsPanel
    .getByRole('combobox', { name: 'Aspect ratio' })
    .selectOption('1:1');
  await tabs.filter({ hasText: 'square.png' }).click();
  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  await expect(canvas).toContainText('2400×1200');
});

test('a size-limit page starts at its limit and saves a JPEG under it', async ({
  page,
}) => {
  const { stepsPanel, settingsPanel } = ui(page);
  await page.goto('/tools/compress-to-20kb');
  await openWithPicker(page, [photo('big.png', 800, 600)]);
  await expect(await outputSettings(page)).toContainText('Compress to 20 KB');
  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  await expect(settingsPanel).toContainText('JPEG');
  const size = await settingsPanel
    .getByText(/^\d+ KB/)
    .first()
    .innerText();
  expect(Number.parseInt(size, 10)).toBeLessThanOrEqual(20);
});

test('new effects render without errors', async ({ page }) => {
  const { toolsPanel, stepsPanel, canvas } = ui(page);
  await openWithPicker(page, [photo('photo.png', 320, 200)]);
  for (const name of [
    'Auto Enhance',
    'Change Hue',
    'Tint Photo',
    'Light Leak',
    'Gradient Overlay',
    'Glitch Effect',
    'VHS Effect',
    'Halftone Effect',
    'Photo to Sketch',
    'Mirror Effect',
  ]) {
    await toolsPanel.getByRole('button', { name, exact: true }).click();
  }
  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  await expect(canvas.locator('[aria-busy="true"]')).toHaveCount(0, {
    timeout: 20_000,
  });
  await expect(canvas).toContainText('320×200');
});

test('a size limit counts KB as 1000 bytes and shrinks before it drops quality', async ({
  page,
}) => {
  const { stepsPanel, settingsPanel, canvas } = ui(page);
  await page.goto('/tools/compress-to-50kb');
  // Noise barely compresses, so 1200×900 can't reach 50 KB without shrinking.
  const noisy = await page.evaluate(async () => {
    const c = new OffscreenCanvas(1200, 900);
    const ctx = c.getContext('2d') as OffscreenCanvasRenderingContext2D;
    const image = ctx.createImageData(1200, 900);
    for (let i = 0; i < image.data.length; i++) {
      image.data[i] = i % 4 === 3 ? 255 : (i * 2654435761) % 251;
    }
    ctx.putImageData(image, 0, 0);
    const blob = await c.convertToBlob({ type: 'image/png' });
    return Array.from(new Uint8Array(await blob.arrayBuffer()));
  });
  await openWithPicker(page, [
    { name: 'noise.png', mimeType: 'image/png', buffer: Buffer.from(noisy) },
  ]);
  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  await expect(canvas.getByText(/Shrunk to \d+×\d+ to fit 50 KB/)).toBeVisible({
    timeout: 20_000,
  });
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download output' }).click(),
  ]);
  const path = await download.path();
  const { size } = await import('node:fs').then((fs) => fs.promises.stat(path));
  expect(size).toBeLessThanOrEqual(50_000);
  await expect(settingsPanel).toContainText('JPEG');
});

test('a passport photo crops to the chosen document size', async ({ page }) => {
  const { toolsPanel, settingsPanel, stepsPanel, canvas } = ui(page);
  await openWithPicker(page, [photo('me.png', 800, 1000)]);
  await toolsPanel.getByRole('button', { name: 'Passport Photo' }).click();
  await expect(
    canvas.getByRole('button', { name: /Passport Photo frame/ }),
  ).toBeVisible();
  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  await expect(canvas).toContainText('413×531');
  await expect(canvas).toContainText('JPEG');

  // A canvas step: it is under the Output's settings.
  await (await outputSettings(page))
    .getByRole('button', { name: /^Passport Photo/ })
    .click();
  await settingsPanel
    .getByRole('combobox', { name: 'Photo size' })
    .selectOption('2 × 2 in · US, India');
  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  await expect(canvas).toContainText('600×600');
});

test('the blur face page starts with a frame to drag over the face', async ({
  page,
}) => {
  await page.goto('/tools/blur-face');
  const { stepsPanel, canvas } = ui(page);
  await openWithPicker(page, [photo('crowd.png', 320, 200)]);
  await expect(stepsPanel).toContainText('Blur Face');
  await expect(
    canvas.getByRole('button', { name: /Blur Face frame/ }),
  ).toBeVisible();
});

test('highlights and shadows darken bright areas and keep colors', async ({
  page,
}) => {
  await page.goto('/tools/highlights-shadows');
  const { stepsPanel, settingsPanel } = ui(page);
  // An orange photo with a white diagonal stripe.
  await openWithPicker(page, [photo('backlit.png', 320, 200)]);
  await expect(stepsPanel).toContainText('highlights -40 · 1 more');

  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  // On the stripe, and on the orange away from it.
  const points: [number, number][] = [
    [100 / 320, 0.5],
    [0.9, 0.2],
  ];
  const [stripe, orange] = await outputPixels(page, points);
  expect(Math.max(...stripe)).toBeLessThan(245);
  // The orange barely moves and stays orange.
  expect(Math.abs(orange[0] - 220)).toBeLessThan(15);
  expect(orange[0]).toBeGreaterThan(orange[1]);
  expect(orange[1]).toBeGreaterThan(orange[2]);

  await stepsPanel
    .getByRole('button', { name: /^Highlights & Shadows/ })
    .click();
  await settingsPanel
    .getByRole('spinbutton', { name: 'Highlights', exact: true })
    .fill('-100');
  await expect(stepsPanel).toContainText('highlights -100');
  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  await expect
    .poll(async () => Math.max(...(await outputPixels(page, points))[0]))
    .toBeLessThan(Math.max(...stripe) - 10);
});

test('the tone curve bends tones per channel, by keyboard and pointer', async ({
  page,
}) => {
  await page.goto('/tools/tone-curve');
  const { stepsPanel, settingsPanel } = ui(page);
  await openWithPicker(page, [solidPhoto('gray.png', 120, 80, [64, 64, 64])]);
  // It starts as a gentle S: a dark gray gets darker.
  await expect(stepsPanel).toContainText('Curve · RGB');
  const output = async () => {
    await stepsPanel.getByRole('button', { name: /^Output/ }).click();
    const [pixel] = await outputPixels(page, [[0.5, 0.5]]);
    await stepsPanel.getByRole('button', { name: /^Tone Curve/ }).click();
    return pixel;
  };
  expect(await output()).toEqual([54, 54, 54]);

  // Behind the curve, faintly, the levels going in, as in Lightroom.
  const backdrop = settingsPanel.getByTestId('curve-backdrop');
  await expect(backdrop.locator('path')).toHaveCount(3);
  await expect(backdrop.locator('svg')).toHaveAttribute('aria-hidden', 'true');

  const point = (name: RegExp) =>
    settingsPanel.getByRole('button', { name, exact: false });
  // Arrow keys move a point a level at a time, Shift ten.
  await point(/^RGB curve point 2 of 4/).press('Shift+ArrowUp');
  await point(/^RGB curve point 2 of 4/).press('Shift+ArrowUp');
  await expect(settingsPanel.getByText('In 64 · Out 74')).toBeVisible();
  expect(await output()).toEqual([74, 74, 74]);

  // Pressing on the blue curve adds a point there; pulling it down cools
  // nothing but blue.
  await settingsPanel
    .getByRole('button', { name: 'Blue', exact: true })
    .click();
  const box = settingsPanel.getByRole('group', { name: 'Blue curve' });
  await box.scrollIntoViewIfNeeded();
  const area = await box.boundingBox();
  if (!area) throw new Error('no curve box');
  await page.mouse.click(
    area.x + area.width * 0.25,
    area.y + area.height * 0.75,
  );
  const added = point(/^Blue curve point 2 of 3/);
  await expect(added).toBeFocused();
  for (let i = 0; i < 3; i++) await added.press('Shift+ArrowDown');
  await expect(stepsPanel).toContainText('Curve · RGB, blue');
  const [r, g, b] = await output();
  expect([r, g]).toEqual([74, 74]);
  expect(b).toBeLessThan(60);

  // Delete takes a point off; the ends stay.
  await settingsPanel
    .getByRole('button', { name: 'Blue', exact: true })
    .click();
  await point(/^Blue curve point 2 of 3/).press('Delete');
  await expect(point(/^Blue curve point 2 of 2/)).toBeVisible();
  await point(/^Blue curve point 1 of 2/).press('Delete');
  await expect(point(/^Blue curve point 1 of 2/)).toBeVisible();
  await expect(stepsPanel).toContainText('Curve · RGB');
  await expect(stepsPanel).not.toContainText('blue');

  // Dragging a point off the box removes it too.
  await settingsPanel.getByRole('button', { name: 'RGB', exact: true }).click();
  await point(/^RGB curve point 3 of 4/).scrollIntoViewIfNeeded();
  const handle = await point(/^RGB curve point 3 of 4/).boundingBox();
  if (!handle) throw new Error('no point');
  await page.mouse.move(
    handle.x + handle.width / 2,
    handle.y + handle.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(handle.x + area.width, handle.y - area.height / 2, {
    steps: 4,
  });
  await page.mouse.up();
  await expect(point(/^RGB curve point 3 of 3/)).toBeVisible();

  await settingsPanel
    .getByRole('button', { name: 'Reset the RGB curve' })
    .click();
  await expect(stepsPanel).toContainText('Straight curve');
  expect(await output()).toEqual([64, 64, 64]);
});

test('a LUT from a .cube file recolors the photo, at the strength set', async ({
  page,
}) => {
  await page.goto('/tools/apply-lut');
  const { stepsPanel, settingsPanel } = ui(page);
  await openWithPicker(page, [
    solidPhoto('color.png', 120, 80, [200, 100, 40]),
  ]);
  await expect(stepsPanel).toContainText('No LUT yet');
  const file = settingsPanel.getByLabel('LUT file (.cube)');

  // Not a LUT: it says why, and nothing changes.
  await file.setInputFiles({
    name: 'notes.cube',
    mimeType: 'text/plain',
    buffer: Buffer.from('hello'),
  });
  await expect(
    page.getByText('This is not a .cube file: no LUT size.'),
  ).toBeVisible();
  await expect(stepsPanel).toContainText('No LUT yet');

  await file.setInputFiles(cubeFile());
  await expect(
    settingsPanel.getByText('Invert', { exact: true }),
  ).toBeVisible();
  await expect(stepsPanel).toContainText(/Apply LUT\s*Invert/);
  const output = async () => {
    await stepsPanel.getByRole('button', { name: /^Output/ }).click();
    const [pixel] = await outputPixels(page, [[0.5, 0.5]]);
    await stepsPanel.getByRole('button', { name: /^Apply LUT/ }).click();
    return pixel;
  };
  expect(await output()).toEqual([55, 155, 215]);

  const strength = settingsPanel.getByRole('spinbutton', { name: 'Strength' });
  await strength.fill('50');
  await strength.blur();
  await expect(stepsPanel).toContainText('Invert · 50%');
  const half = await output();
  for (const [i, value] of [128, 128, 128].entries()) {
    expect(Math.abs(half[i] - value)).toBeLessThan(3);
  }

  // A long name wraps in Settings, and the step reads as a LUT.
  await file.setInputFiles({
    name: `${LONG_NAME}.cube`,
    mimeType: 'text/plain',
    buffer: Buffer.from(INVERT_CUBE.replace('TITLE "Invert"\n', '')),
  });
  await expect(settingsPanel.getByText(LONG_NAME)).toBeVisible();
  await expect(stepsPanel).toContainText(/Apply LUT\s*LUT · 50%/);
  await expectNoHorizontalOverflow(page);

  await settingsPanel
    .getByRole('button', { name: 'Remove the lut file' })
    .click();
  await expect(stepsPanel).toContainText('No LUT yet');
});

test('a .cube file dropped on the workspace goes on the photo as a LUT', async ({
  page,
}) => {
  const { stepsPanel, canvas } = ui(page);
  // Nothing to put it on yet.
  await dragFiles(canvas, [cubeFile()]);
  await expect(page.getByText('Open a photo first')).toBeVisible();

  await openWithPicker(page, [
    solidPhoto('color.png', 120, 80, [200, 100, 40]),
  ]);
  await dragFiles(canvas, [cubeFile()]);
  await expect(stepsPanel).toContainText(/Apply LUT\s*Invert/);
  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  expect(await outputPixels(page, [[0.5, 0.5]])).toEqual([[55, 155, 215]]);
});

test('adjust light & color has the tone sliders too', async ({ page }) => {
  const { toolsPanel, stepsPanel, settingsPanel } = ui(page);
  await openWithPicker(page, [photo('photo.png', 320, 200)]);
  await toolsPanel
    .getByRole('button', { name: 'Adjust Light & Color', exact: true })
    .click();
  await expect(stepsPanel).toContainText('No change');
  await settingsPanel
    .getByRole('spinbutton', { name: 'Highlights', exact: true })
    .fill('-100');
  await expect(stepsPanel).toContainText('highlights -100');

  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  await expect
    .poll(async () =>
      Math.max(...(await outputPixels(page, [[100 / 320, 0.5]]))[0]),
    )
    .toBeLessThan(230);
});

test('the color mixer changes one color and switches sliders by channel', async ({
  page,
}) => {
  await page.goto('/tools/hsl-color-mixer');
  const { stepsPanel, settingsPanel } = ui(page);
  // An orange photo with a white diagonal stripe.
  await openWithPicker(page, [photo('sunset.png', 320, 200)]);
  await expect(stepsPanel).toContainText('HSL Color Mixer');

  const orange = settingsPanel.getByRole('spinbutton', {
    name: 'Orange',
    exact: true,
  });
  await orange.fill('-100');
  await expect(stepsPanel).toContainText('orange sat -100');

  // Hue sliders are their own: they start at 0.
  const channel = (name: string) =>
    settingsPanel
      .getByRole('group', { name: 'Adjust', exact: true })
      .getByRole('button', { name, exact: true });
  await channel('Hue').click();
  await expect(channel('Hue')).toHaveAttribute('aria-pressed', 'true');
  await expect(orange).toHaveValue('0');
  await channel('Saturation').click();
  await expect(orange).toHaveValue('-100');

  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  const [stripe, background] = await outputPixels(page, [
    [100 / 320, 0.5],
    [0.9, 0.2],
  ]);
  // The orange turns almost gray; the white stays white.
  expect(Math.max(...background) - Math.min(...background)).toBeLessThan(40);
  expect(Math.min(...stripe)).toBeGreaterThan(245);
});
