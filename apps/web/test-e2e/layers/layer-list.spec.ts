import { expect, expectNoCutText, settle, test } from '../fixtures';
import {
  dragTo,
  listed,
  made,
  openWith,
  pickedRows,
  pressRow,
  rowOf,
  ui,
} from './layer-list-drags';

/*
 * The layers' list by hand: order and groups by dragging, several at once,
 * names and colors, finding, how layers are laid, and merging.
 */

test('a row dragged goes where the line is, one undo', async ({ page }) => {
  await openWith(page, ['A', 'B', 'C']);
  expect(await listed(page)).toEqual(['C', 'B', 'A', 'Photo']);
  await dragTo(page, 'C', 'A', 'under');
  await expect(page.locator('[data-drop-line]')).toHaveCount(1);
  await page.mouse.up();
  await expect.poll(() => listed(page)).toEqual(['B', 'A', 'C', 'Photo']);
  await expect(page.locator('[data-drop-line]')).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => listed(page)).toEqual(['C', 'B', 'A', 'Photo']);
  // Escape lets go of it where it was.
  await dragTo(page, 'C', 'A', 'under');
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect(await listed(page)).toEqual(['C', 'B', 'A', 'Photo']);
});

test('into a group, and out at its foot by how far to the side', async ({
  page,
}) => {
  const layers = await openWith(page, ['A', 'B', 'C', 'D']);
  // All of them in sight: nothing scrolls under the pointer.
  await page.getByRole('button', { name: 'Only the list' }).click();
  await made(page, 'group_into_layer', {
    stepIds: [layers.B.stepId, layers.C.stepId],
    name: 'Group',
  });
  await expect
    .poll(() => listed(page))
    .toEqual(['D', 'Group', '-C', '-B', 'A', 'Photo']);
  // On the middle of the group: into it, on top.
  await dragTo(page, 'D', 'Group', 'middle');
  await expect(rowOf(page, 'Group')).toHaveAttribute('data-into');
  await page.mouse.up();
  await expect
    .poll(() => listed(page))
    .toEqual(['Group', '-D', '-C', '-B', 'A', 'Photo']);
  // Under its lowest, straight down: still in it.
  await dragTo(page, 'D', 'B', 'under');
  await expect(page.locator('[data-drop-line]')).toHaveAttribute(
    'data-drop-line',
    '1',
  );
  // And to the left: out of it.
  const box = await rowOf(page, 'B').boundingBox();
  if (!box) throw new Error('no row');
  await page.mouse.move(box.x + 30, box.y + box.height - 4, { steps: 3 });
  await expect(page.locator('[data-drop-line]')).toHaveAttribute(
    'data-drop-line',
    '0',
  );
  await page.mouse.up();
  await expect
    .poll(() => listed(page))
    .toEqual(['Group', '-C', '-B', 'D', 'A', 'Photo']);
});

test('folded, a group opens for what is dragged, and stays as it is left', async ({
  page,
}) => {
  const layers = await openWith(page, ['A', 'B', 'C']);
  await made(page, 'group_into_layer', {
    stepIds: [layers.A.stepId, layers.B.stepId],
    name: 'Group',
  });
  await rowOf(page, 'Group')
    .getByRole('button', { name: 'Fold Group' })
    .click();
  await expect.poll(() => listed(page)).toEqual(['C', 'Group', 'Photo']);
  await dragTo(page, 'C', 'Group', 'middle', { rest: true });
  await expect
    .poll(() => listed(page))
    .toEqual(['C', 'Group', '-B', '-A', 'Photo']);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await rowOf(page, 'Group')
    .getByRole('button', { name: 'Fold Group' })
    .click();
  // Selecting what is in it shows it.
  await made(page, 'select', { id: layers.A.stepId });
  await expect.poll(() => listed(page)).toContain('-A');
  // Folding is no edit: Undo goes past it.
  await rowOf(page, 'Group')
    .getByRole('button', { name: 'Fold Group' })
    .click();
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => listed(page)).toEqual(['C', 'B', 'A', 'Photo']);
});

test('resting on a row offers what dropping on it does', async ({ page }) => {
  await openWith(page, ['A', 'B', 'C']);
  const ways = page.locator('[data-drop-ways]');
  // Passing over it is only the order.
  await dragTo(page, 'C', 'A', 'middle');
  await expect(ways).toHaveCount(0);
  await page.mouse.up();
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => listed(page)).toEqual(['C', 'B', 'A', 'Photo']);

  const dropOn = async (way: string) => {
    await dragTo(page, 'C', 'A', 'middle', { rest: true });
    await expect(ways).toHaveCount(1);
    const box = await page.locator(`[data-drop-way="${way}"]`).boundingBox();
    if (!box) throw new Error('no way');
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, {
      steps: 4,
    });
    await expect(page.locator(`[data-drop-way="${way}"]`)).toHaveAttribute(
      'data-on',
    );
    await page.mouse.up();
  };
  await dropOn('group');
  await expect
    .poll(() => listed(page))
    .toEqual(['B', 'Layer 4', '-C', '-A', 'Photo']);
  await page.keyboard.press('ControlOrMeta+z');
  await dropOn('inside');
  await expect.poll(() => listed(page)).toEqual(['B', 'C', 'A', 'Photo']);
  await expect(rowOf(page, 'C').locator('[data-only-mark]')).toHaveAttribute(
    'aria-label',
    'Only inside “A”',
  );
  await page.keyboard.press('ControlOrMeta+z');
  await dropOn('hide');
  await expect(rowOf(page, 'A').locator('[data-row-mask]')).toHaveCount(1);
  await expect(
    rowOf(page, 'C').getByRole('button', { name: 'Show' }),
  ).toBeVisible();
});

test('⌥ between two rows keeps the upper inside the lower, and lets it go', async ({
  page,
}) => {
  await openWith(page, ['A', 'B']);
  const box = await rowOf(page, 'B').boundingBox();
  if (!box) throw new Error('no row');
  const press = async () => {
    await page.keyboard.down('Alt');
    await page.mouse.click(box.x + 70, box.y + box.height - 3);
    await page.keyboard.up('Alt');
  };
  await press();
  await expect(rowOf(page, 'B').locator('[data-only-mark]')).toHaveCount(1);
  await press();
  await expect(rowOf(page, 'B').locator('[data-only-mark]')).toHaveCount(0);
});

test('several picked with ⇧ and ⌘ go together', async ({ page }) => {
  await openWith(page, ['A', 'B', 'C', 'D']);
  await pressRow(page, 'D');
  await pressRow(page, 'B', ['Shift']);
  expect(await pickedRows(page)).toEqual(['D', 'C', 'B']);
  await pressRow(page, 'C', ['ControlOrMeta']);
  expect(await pickedRows(page)).toEqual(['D', 'B']);
  await expect(ui(page).column.getByRole('heading').first()).toHaveText(
    '2 selected',
  );
  // Dragged by one of them, both go.
  await dragTo(page, 'B', 'A', 'under');
  await page.mouse.up();
  await expect.poll(() => listed(page)).toEqual(['C', 'A', 'D', 'B', 'Photo']);
  expect(await pickedRows(page)).toEqual(['D', 'B']);
  // Hidden, laid, and back a place, each one undo.
  const bar = page.getByRole('toolbar', { name: 'Layers selected' });
  await bar.getByRole('button', { name: 'Hide' }).click();
  await expect(rowOf(page, 'D')).toContainText('D');
  await expect(
    rowOf(page, 'D').getByRole('button', { name: 'Show' }),
  ).toHaveCount(1);
  await expect(
    rowOf(page, 'B').getByRole('button', { name: 'Show' }),
  ).toHaveCount(1);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(
    rowOf(page, 'B').getByRole('button', { name: 'Hide' }),
  ).toHaveCount(1);
  await page.keyboard.press('ControlOrMeta+]');
  await expect.poll(() => listed(page)).toEqual(['C', 'D', 'B', 'A', 'Photo']);
  await page.keyboard.press('Delete');
  await expect.poll(() => listed(page)).toEqual(['C', 'A', 'Photo']);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => listed(page)).toEqual(['C', 'D', 'B', 'A', 'Photo']);
});

test('⌘G groups what is picked, and ⇧⌘G takes it apart', async ({ page }) => {
  await openWith(page, ['A', 'B', 'C']);
  await pressRow(page, 'A');
  await pressRow(page, 'C', ['ControlOrMeta']);
  await page.keyboard.press('ControlOrMeta+g');
  await expect
    .poll(() => listed(page))
    .toEqual(['Layer 4', '-C', '-A', 'B', 'Photo']);
  await page.keyboard.press('Shift+ControlOrMeta+g');
  await expect.poll(() => listed(page)).toEqual(['C', 'A', 'B', 'Photo']);
});

test('names and colors, typed and marked where they are listed', async ({
  page,
}) => {
  await openWith(page, ['A', 'B']);
  await rowOf(page, 'A').getByRole('button').first().dblclick();
  const field = page.locator('[data-layer-list]').getByRole('textbox');
  await expect(field).toBeFocused();
  await field.fill('로고 배경');
  await field.press('Enter');
  await expect.poll(() => listed(page)).toEqual(['B', '로고 배경', 'Photo']);
  await page.keyboard.press('F2');
  await field.fill('nothing');
  await field.press('Escape');
  expect(await listed(page)).toEqual(['B', '로고 배경', 'Photo']);
  // Emptied, it is what it is again.
  await page.keyboard.press('F2');
  await field.fill('');
  await field.press('Enter');
  await expect.poll(() => listed(page)).toEqual(['B', 'Shape', 'Photo']);

  await rowOf(page, 'B').click({ button: 'right' });
  await page.getByRole('button', { name: 'Violet' }).click();
  await page.keyboard.press('Escape');
  await expect(
    rowOf(page, 'B').locator('[data-row-mark="violet"]'),
  ).toHaveCount(1);
});

test('layers are found by name, kind, color and state, and picked', async ({
  page,
}) => {
  const layers = await openWith(page, ['Sun', 'Sea', 'Sand']);
  await made(page, 'add_layer', {
    toolId: 'layer:text',
    values: { text: 'Sunny days' },
  });
  await made(page, 'set_hidden', { id: layers.Sea.layerId, hidden: true });
  await page.keyboard.press('Alt+Shift+ControlOrMeta+f');
  const field = page.getByRole('textbox', { name: 'Find layers' });
  await expect(field).toBeFocused();
  await field.fill('sun');
  await expect.poll(() => listed(page)).toEqual(['Text', 'Sun']);
  await field.press('Enter');
  expect(await pickedRows(page)).toEqual(['Text', 'Sun']);
  await field.fill('');
  await page.getByRole('button', { name: 'What to find' }).click();
  await page.locator('[data-find="hidden"]').click();
  await expect.poll(() => listed(page)).toEqual(['Sea']);
  // Found, it can be shown again.
  await page.locator('[data-find="hidden"]').click();
  await page.locator('[data-find="text"]').click();
  await expect.poll(() => listed(page)).toEqual(['Text']);
  await page.keyboard.press('Escape');
  await field.focus();
  await field.press('Escape');
  await expect.poll(() => listed(page)).toHaveLength(5);
});

test('how layers are laid is said on the row and set in the list', async ({
  page,
}) => {
  await openWith(page, ['A', 'B']);
  await pressRow(page, 'A');
  await page.locator('[data-layer-mix]').click();
  await page.locator('[data-blend="multiply"]').click();
  await page.getByRole('spinbutton', { name: 'Opacity' }).fill('40');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await expect(rowOf(page, 'A').locator('[data-row-mix]')).toHaveText(
    'Multiply · 40%',
  );
  await expect(page.locator('[data-layer-mix]')).toHaveText('Multiply · 40%');
  await expect(rowOf(page, 'B').locator('[data-row-mix]')).toHaveCount(0);
  await settle(page);
});

test('⌘E merges, and says when the picture is another; so it can be as it looked', async ({
  page,
}) => {
  const layers = await openWith(page, ['A', 'B']);
  await made(page, 'set_values', {
    stepId: layers.B.stepId,
    values: null,
    props: { 'layer.blend': 'multiply' },
  });
  await pressRow(page, 'A');
  await pressRow(page, 'B', ['ControlOrMeta']);
  await page.keyboard.press('ControlOrMeta+e');
  await expect.poll(() => listed(page)).toEqual(['B', 'Photo']);
  const said = page.getByText('The picture may look different now');
  await expect(said).toBeVisible();
  // Beside the dock there is little room: its words are whole all the same.
  await expectNoCutText(page, 'a narrow toast');
  await page.getByRole('button', { name: 'Merge as it looked' }).click();
  await expect.poll(() => listed(page)).toEqual(['B', 'Photo']);
  await expect(page.getByText('Merge as seen').first()).toHaveCount(0);
});

test('a locked layer stays: no drag, delete or merge', async ({ page }) => {
  await openWith(page, ['A', 'B']);
  await pressRow(page, 'B');
  await page.keyboard.press('/');
  await expect(rowOf(page, 'B').locator('[data-row-locked]')).toHaveCount(1);
  await page.keyboard.press('Delete');
  await page.keyboard.press('ControlOrMeta+e');
  await dragTo(page, 'B', 'A', 'under');
  await page.mouse.up();
  expect(await listed(page)).toEqual(['B', 'A', 'Photo']);
  await expect(page.getByText('The layer is locked.').first()).toBeVisible();
});

test('the eye with ⌥ shows only that layer, and the others as they were', async ({
  page,
}) => {
  await openWith(page, ['A', 'B', 'C']);
  const eye = (name: string) =>
    rowOf(page, name).getByRole('button', { name: /^(Hide|Show)$/ });
  await rowOf(page, 'C').hover();
  await eye('C').click();
  await rowOf(page, 'A').hover();
  await eye('A').click({ modifiers: ['Alt'] });
  await expect(eye('B')).toHaveAccessibleName('Show');
  await eye('A').click({ modifiers: ['Alt'] });
  await expect(eye('B')).toHaveAccessibleName('Hide');
  await expect(eye('C')).toHaveAccessibleName('Show');
});

test('everything like one is picked from its menu', async ({ page }) => {
  await openWith(page, ['A', 'B', 'C']);
  await made(page, 'add_layer', {
    toolId: 'layer:text',
    values: { text: 'Hi' },
  });
  await rowOf(page, 'B').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Select the same' }).hover();
  await page.getByRole('menuitem', { name: /^Same kind/ }).click();
  await expect.poll(() => pickedRows(page)).toEqual(['C', 'B', 'A']);
});
