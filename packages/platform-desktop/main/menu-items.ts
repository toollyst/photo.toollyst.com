import type { AppMenuSection } from '@photo/platform';

import { menuAccelerator } from './menu-keys';

/** What the editor puts in the menus is checked before the app shows it. */
type Item = {
  id: string;
  label: string;
  enabled: boolean;
  key: string | undefined;
};
export type MenuItems = Partial<Record<AppMenuSection['menu'], Item[][]>>;

const MENUS: readonly string[] = ['file', 'edit', 'layer', 'select', 'view'];
const MOST = 40;

const text = (value: unknown, most: number): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= most;

/** What the window sent, by menu; what isn't a menu's line is left out. */
export function menuItems(sent: unknown): MenuItems {
  const made: MenuItems = {};
  if (!Array.isArray(sent)) return made;
  for (const section of sent.slice(0, MENUS.length)) {
    const { menu, groups } = (section ?? {}) as Record<string, unknown>;
    if (typeof menu !== 'string' || !MENUS.includes(menu)) continue;
    if (!Array.isArray(groups)) continue;
    made[menu as AppMenuSection['menu']] = groups
      .slice(0, MOST)
      .map((group) =>
        (Array.isArray(group) ? group : [])
          .slice(0, MOST)
          .flatMap((item): Item[] => {
            const { id, label, key, enabled } = (item ?? {}) as Record<
              string,
              unknown
            >;
            if (!text(id, 100) || !text(label, 200)) return [];
            return [
              {
                id,
                label,
                enabled: enabled === true,
                key: typeof key === 'string' ? menuAccelerator(key) : undefined,
              },
            ];
          }),
      )
      .filter((group) => group.length);
  }
  return made;
}

/** Whether two differ only in what can be done now: the menu needn't be made again. */
export function sameLines(a: MenuItems, b: MenuItems): boolean {
  const lines = (items: MenuItems) =>
    JSON.stringify(items, (name, value) =>
      name === 'enabled' ? undefined : value,
    );
  return lines(a) === lines(b);
}

/**
 * The key such a line shows. The window acts on its own keys: elsewhere the
 * menu shows them and doesn't take them. A Mac's menu takes every key it
 * shows, and says so (`key:`) for the window to act as on the key; one
 * without ⌘ or ⌥ would take the letter from what is typed, so it isn't shown.
 */
export function lineKey(
  accelerator: string | undefined,
  platform: string,
): { accelerator?: string; registerAccelerator?: false } {
  if (!accelerator) return {};
  if (platform !== 'darwin') {
    return { accelerator, registerAccelerator: false };
  }
  return /(^|\+)(CommandOrControl|Alt)\+/.test(accelerator)
    ? { accelerator }
    : {};
}
