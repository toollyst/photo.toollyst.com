import {
  type HeldTool,
  heldTool,
  type KeyCommand,
  msg,
  SELECT,
  type Tool,
  type ToolGroup,
  tools,
} from '@photo/editor';

/** The dock's groups of tools that make something: a tile each. */
const MAKING: readonly ToolGroup[] = ['draw', 'type', 'measure'];

/** Those that work on the photo: a tile each beside the values, whatever is selected. */
export const PHOTO_GROUPS: readonly ToolGroup[] = [
  'area',
  'retouch',
  'reshape',
  'crop',
];

const inGroup = (group: ToolGroup): Tool[] =>
  tools().filter((tool) => tool.group === group);

/** The tools of a group kept in hand. */
export const toolsIn = (group: ToolGroup): HeldTool[] =>
  inGroup(group).filter((tool): tool is HeldTool => tool.kind === 'held');

/**
 * The tools that have a tile on the dock: every one that points, and of
 * each group that makes something the one it last had in hand.
 */
export function dockGroups(last: Partial<Record<ToolGroup, string>>): Tool[][] {
  const making = MAKING.flatMap((group) => {
    const own = inGroup(group);
    return own.find(({ id }) => id === last[group]) ?? own[0] ?? [];
  });
  return [inGroup(SELECT), making].filter((group) => group.length);
}

/** Those without a tile: their button is with the photo's values, or the View menu and two fingers take them. */
const NO_TILE: readonly ToolGroup[] = ['color', 'view'];

/** Every tool there is, in the order their tiles stand: the dock's, the photo's, then those without one. */
export const toolsInOrder = (): Tool[] =>
  ([SELECT, ...MAKING, ...PHOTO_GROUPS, ...NO_TILE] as const).flatMap(inGroup);

/** Goes round the tools of the one in hand's group. */
export const NEXT_TOOL_KEY: KeyCommand = {
  id: 'tool.next',
  what: msg('Next tool of its group'),
  keys: ['`'],
};

/** The tool after the one in hand in its group, those that work on this photo alone; null when it has no other. */
export function nextToolOf(photoId: string): string | null {
  const now = heldTool(photoId);
  const group = tools().find(({ id }) => id === now)?.group;
  if (!group) return null;
  const all = toolsIn(group).filter((tool) => tool.fits?.(photoId) ?? true);
  const next = all[(all.findIndex(({ id }) => id === now) + 1) % all.length];
  return next && next.id !== now ? next.id : null;
}
