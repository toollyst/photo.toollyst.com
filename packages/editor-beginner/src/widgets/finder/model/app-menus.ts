import type { AppMenuItem, AppMenuSection } from '@photo/editor/platform';

import type { Command } from './commands';

/*
 * The app's own menus (the desktop app's Edit, Layer, Select, View), filled
 * from the same commands the finder has: a line is a command by its key's
 * name, or by its own.
 */

type Line = { key: string } | { id: string };
type Lines = readonly (readonly Line[])[];

const keys = (...all: string[]): Line[] => all.map((key) => ({ key }));
const ids = (...all: string[]): Line[] => all.map((id) => ({ id }));

const MENUS: readonly { menu: AppMenuSection['menu']; lines: Lines }[] = [
  {
    menu: 'file',
    lines: [
      keys('edits.save', 'edits.save-as'),
      ids('app:duplicate'),
      [{ id: 'app:export' }, ...keys('edits.export', 'edits.pages')],
      [
        ...keys('edits.merge', 'edits.layers'),
        { id: 'app:layer-files' },
        { id: 'app:lut' },
      ],
    ],
  },
  {
    menu: 'edit',
    lines: [
      keys('photo.undo', 'photo.redo'),
      keys('view.find'),
      keys('copy.shown', 'paste.inside', 'paste.outside'),
      keys('paste.under', 'paste.pages'),
      keys('edits.copy', 'edits.paste'),
      keys('edits.auto', 'edits.gray'),
    ],
  },
  {
    menu: 'layer',
    lines: [
      [{ key: 'tool.add' }],
      keys(
        'layer.duplicate',
        'layer.rename',
        'layer.group',
        'layer.ungroup',
        'layer.merge',
        'layer.stamp',
      ),
      keys('layer.up', 'layer.down', 'layer.lock'),
      ids('layer:flip-horizontal', 'layer:flip-vertical'),
      keys('layer.find'),
      ids('tidy:empty', 'tidy:hidden', 'tidy:effects', 'tidy:masks'),
      keys('layer.delete'),
    ],
  },
  {
    menu: 'select',
    lines: [
      keys('area.none', 'area.again', 'area.invert'),
      ids('do:select-subject', 'do:select-sky'),
      ids('tool:select-people', 'tool:select-object', 'tool:select-color'),
      ids('tool:refine-edge', 'tool:transform-area'),
      ids('do:save-selection', 'do:saved-selections'),
    ],
  },
  {
    menu: 'view',
    lines: [
      keys('view.zoom-in', 'view.zoom-out', 'view.actual', 'view.fit'),
      [{ id: 'tool:turn-view' }, ...keys('view.mirror', 'view.upright')],
      keys('view.beside', 'view.two', 'view.print'),
      keys('view.rulers', 'view.guides', 'view.grid', 'view.snap'),
      keys('view.focus', 'view.properties'),
      keys('view.only', 'view.lines', 'view.pixels', 'view.inside'),
      keys('view.print-size', 'view.keep'),
      keys('view.tiled', 'view.over', 'view.marks'),
      keys('view.protan', 'view.deutan', 'view.tritan'),
      keys('view.full', 'view.lights', 'view.second'),
    ],
  },
];

/** Undo and Redo do what they can in a field too, whatever the photo has. */
const inText = (id: string) => id === 'photo.undo' || id === 'photo.redo';

const nameOf = (line: Line) => ('key' in line ? line.key : line.id);

/** The command a line is now: one of what is selected before the same with nothing selected. */
export const commandOf = (
  commands: readonly Command[],
  name: string,
): Command | undefined =>
  commands.find(({ id }) => id === name) ??
  commands.find(({ key }) => key === name);

/** The menus as they stand; with no photo open every line is there and none can be pressed. */
export function menusFrom(
  commands: readonly Command[],
  say: (name: string) => string,
  keyOf: (id: string) => string | null,
  open: boolean,
): AppMenuSection[] {
  return MENUS.map(({ menu, lines }) => ({
    menu,
    groups: lines.map((group) =>
      group.flatMap((line): AppMenuItem[] => {
        const id = nameOf(line);
        const command = commandOf(commands, id);
        return command
          ? [
              {
                id,
                label: say(command.name),
                key: command.key ? keyOf(command.key) : null,
                enabled: open && (!command.why || inText(id)),
              },
            ]
          : [];
      }),
    ),
  }));
}
