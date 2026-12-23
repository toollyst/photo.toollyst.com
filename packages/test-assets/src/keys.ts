/*
 * Keys as the app shows them on the machine the tests run on: a Mac's
 * symbols, or Ctrl, Alt and Shift on Windows and Linux.
 */

/** `⇧⌘B` as shown here: itself on a Mac, `Ctrl+Shift+B` elsewhere. */
export function keyShown(mac: string, platform: string = process.platform) {
  const [, held = '', key = ''] = /^([⌥⇧⌘]*)(.*)$/.exec(mac) ?? [];
  if (platform === 'darwin') return mac;
  return [
    held.includes('⌘') ? 'Ctrl' : null,
    held.includes('⌥') ? 'Alt' : null,
    held.includes('⇧') ? 'Shift' : null,
    key,
  ]
    .filter(Boolean)
    .join('+');
}
