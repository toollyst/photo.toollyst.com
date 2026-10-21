import { expect, expectNoHorizontalOverflow, test } from '../fixtures';

test('on a phone, the story’s words sit above the picture, clear of it', async ({
  page,
}) => {
  await page.goto('/');
  await page.locator('section[data-part]').evaluate((story) => {
    const top = story.getBoundingClientRect().top + window.scrollY;
    window.scrollTo(
      0,
      top + 0.5 * ((story as HTMLElement).offsetHeight - window.innerHeight),
    );
  });
  const words = page.locator('section[data-part] li.visible');
  await expect(words).toHaveCount(1);
  const [told, stack] = [
    await words.boundingBox(),
    await page.locator('[data-stack]').boundingBox(),
  ];
  if (!told || !stack) throw new Error('no words or picture');
  expect(told.y + told.height).toBeLessThanOrEqual(stack.y + 1);
  expect(stack.y + stack.height).toBeLessThanOrEqual(
    page.viewportSize()?.height ?? 0,
  );
  await expectNoHorizontalOverflow(page);
});
