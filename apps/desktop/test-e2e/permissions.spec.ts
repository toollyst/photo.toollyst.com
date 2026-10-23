import { expect, test } from './fixtures';

/*
 * The window has what it uses of the device (the fonts installed here) and
 * nothing else: every other permission a page could ask for is denied
 * without asking (RT-43).
 */

test('the window gets only the permissions it uses (RT-43)', async ({
  launch,
}) => {
  const { page } = await launch();
  const states = await page.evaluate(async () => {
    const names = [
      'local-fonts',
      'persistent-storage',
      'clipboard-read',
      'window-management',
      'screen-wake-lock',
      'storage-access',
      'geolocation',
      'notifications',
    ];
    const found: Record<string, string> = {};
    for (const name of names) {
      try {
        found[name] = (
          await navigator.permissions.query({
            name,
          } as unknown as PermissionDescriptor)
        ).state;
      } catch {
        found[name] = 'unsupported';
      }
    }
    return found;
  });
  expect(states['local-fonts']).toBe('granted');
  // Asked of every other: never granted.
  for (const name of [
    'persistent-storage',
    'clipboard-read',
    'window-management',
    'screen-wake-lock',
    'storage-access',
    'geolocation',
    'notifications',
  ]) {
    expect(states[name], name).not.toBe('granted');
  }
});
