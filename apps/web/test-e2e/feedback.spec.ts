import { expect, test } from './fixtures';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page
    .getByRole('banner')
    .getByRole('button', { name: 'Send feedback' })
    .click();
});

const mailto = async (page: import('@playwright/test').Page) => {
  const href = await page
    .getByRole('button', { name: 'Open email app' })
    .getAttribute('href');
  expect(href).toBeTruthy();
  const url = new URL(href ?? '');
  return {
    to: url.pathname,
    subject: url.searchParams.get('subject') ?? '',
    body: url.searchParams.get('body') ?? '',
  };
};

test('sending needs a message', async ({ page }) => {
  const send = page.getByRole('button', { name: 'Open email app' });
  await expect(send).toHaveAttribute('aria-disabled', 'true');
  await page
    .getByRole('textbox', { name: 'Message' })
    .fill('Please add a crop tool');
  await expect(send).not.toHaveAttribute('aria-disabled', 'true');
});

test('a feature idea goes to the feedback address without browser details', async ({
  page,
}) => {
  await page
    .getByRole('textbox', { name: 'Message' })
    .fill('Please add a crop tool\nwith presets');
  const mail = await mailto(page);
  expect(mail.to).toBe('dev.chamomile@gmail.com');
  expect(mail.subject).toBe(
    '[Toollyst Photo] Feature idea: Please add a crop tool',
  );
  expect(mail.body).toBe('Please add a crop tool\nwith presets');
});

test('a bug report includes browser details, and the choice is visible', async ({
  page,
}) => {
  const bug = page.getByRole('button', { name: 'Bug', exact: true });
  await bug.click();
  await expect(bug).toHaveAttribute('aria-pressed', 'true');
  await expect(
    page.getByRole('button', { name: 'Feature idea' }),
  ).toHaveAttribute('aria-pressed', 'false');
  await expect(
    page.getByRole('checkbox', { name: 'Include browser details' }),
  ).toBeChecked();
  await page
    .getByRole('textbox', { name: 'Message' })
    .fill('The canvas went blank');
  const mail = await mailto(page);
  expect(mail.subject).toBe('[Toollyst Photo] Bug: The canvas went blank');
  expect(mail.body).toContain('The canvas went blank\n\n---\nPage: /');
  expect(mail.body).toContain('Browser: ');
  expect(mail.body).toContain('History: off');
  expect(mail.body).toContain('Photos: 0');

  await page.getByRole('checkbox', { name: 'Include browser details' }).click();
  expect((await mailto(page)).body).toBe('The canvas went blank');
});

test('very long messages are shortened to keep the link working', async ({
  page,
}) => {
  await page
    .getByRole('textbox', { name: 'Message' })
    .fill('word '.repeat(2000));
  const href = await page
    .getByRole('button', { name: 'Open email app' })
    .getAttribute('href');
  expect(href?.length ?? 0).toBeLessThanOrEqual(1900);
});

test('the address and message can be copied for webmail users', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByRole('button', { name: 'Copy email address' }).click();
  await expect(page.getByText('Email address copied')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    'dev.chamomile@gmail.com',
  );

  await page.getByRole('textbox', { name: 'Message' }).fill('Hello');
  await page.getByRole('button', { name: 'Copy message' }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    'Hello',
  );
});

test('feedback also opens from the start page and the command palette', async ({
  page,
}) => {
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await page
    .getByRole('main')
    .getByRole('button', { name: 'Send feedback' })
    .click();
  await expect(
    page.getByRole('dialog', { name: 'Send feedback' }),
  ).toBeVisible();
  await page.keyboard.press('Escape');

  await page.keyboard.press('ControlOrMeta+k');
  await page.getByRole('option', { name: 'Report a bug…' }).click();
  await expect(
    page.getByRole('button', { name: 'Bug', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
});
