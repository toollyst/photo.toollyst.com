import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  test,
} from '../fixtures';

test('on a tablet, the finished picture is beside what was asked, and the steps’ band names the step', async ({
  page,
}) => {
  await page.goto('/samples/product-ad');
  const top = page.getByRole('region', {
    name: 'A serum launch ad, made by AI.',
  });
  const finished = await top
    .getByRole('img', { name: 'A serum launch ad, finished' })
    .boundingBox();
  const asked = await top.getByText('They asked').boundingBox();
  if (!finished || !asked) throw new Error('no top');
  expect(asked.x).toBeGreaterThan(finished.x + finished.width / 2);

  const steps = page.getByRole('region', {
    name: 'Step by step. Each one a layer.',
  });
  await steps.getByRole('button', { name: /^09/ }).click();
  // Beside the picture, the step by name; it stays at the top.
  await expect(
    steps.getByText('The product line', { exact: true }).first(),
  ).toBeVisible();
  await steps.getByRole('listitem').nth(11).scrollIntoViewIfNeeded();
  const tag = await steps.getByText('Step 09 / 12').boundingBox();
  if (!tag) throw new Error('no band');
  expect(tag.y).toBeGreaterThan(0);
  expect(tag.y).toBeLessThan(500);
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page);
});
