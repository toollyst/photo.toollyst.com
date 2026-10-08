import {
  callTool,
  expect,
  makePng,
  outputPixels,
  stubFaceModel,
  test,
  ui,
} from './fixtures';

/*
 * Faces (docs/local-models.md): the face model on the device finds the
 * faces, and a face layer reshapes one. No screen offers it yet, so an
 * agent does it through the same edit a screen will call; the model is a
 * stand-in (`stubFaceModel`) and the pixels are checked.
 */

const WHITE = [255, 255, 255];
const near = (pixel: number[], color: number[]) =>
  pixel.every((value, i) => Math.abs(value - color[i]) < 40);

test('finds the faces and slims one, under the layers, from the model kept on the device', async ({
  page,
}) => {
  await page.goto('/');
  const { downloads } = await stubFaceModel(page, [
    { x: 0.5, y: 0.5, size: 0.3 },
    { x: 0.15, y: 0.2, size: 0.1 },
  ]);
  // A diagonal white stripe on orange crosses the big face's jaw.
  await callTool(
    page,
    'open_image',
    {
      name: 'portrait.png',
      mimeType: 'image/png',
      data: makePng(400, 400).toString('base64'),
      photoId: null,
    },
    'auto',
  );
  await expect(ui(page).photoRows).toHaveCount(1);

  const scene = await callTool(page, 'get_scene', { photoId: null });
  expect(scene.data.faces).toEqual([
    expect.objectContaining({
      face: 1,
      box: expect.objectContaining({ x: 0.1 }),
    }),
    expect.objectContaining({
      face: 2,
      box: expect.objectContaining({ x: 0.35 }),
    }),
  ]);

  await ui(page)
    .stepsPanel.getByRole('button', { name: /^Output/ })
    .click();
  const spots: [number, number][] = [
    [0.66, 0.62],
    [0.05, 0.95],
  ];
  const before = await outputPixels(page, spots);
  expect(near(before[0], WHITE)).toBe(true);

  const made = await callTool(
    page,
    'reshape_face',
    { photoId: null, face: 2, set: { width: -100, jawline: -100 } },
    'auto',
  );
  expect(made.data).toMatchObject({ changed: true, proposed: false });
  await expect(
    ui(page).stepsPanel.getByText('Face', { exact: true }),
  ).toBeVisible();
  await ui(page)
    .stepsPanel.getByRole('button', { name: /^Output/ })
    .click();
  const after = await outputPixels(page, spots);
  // The jaw came in, so the stripe there moved toward the middle...
  expect(near(after[0], WHITE)).toBe(false);
  // ...and away from the face nothing moved.
  expect(after[1]).toEqual(before[1]);
  expect(downloads.count).toBe(0);
});
