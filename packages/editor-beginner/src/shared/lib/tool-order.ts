import {
  type HeldTool,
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

/** Those whose button is with the photo's values: no tile. */
const WITH_VALUES: readonly ToolGroup[] = ['color'];

/** Every tool there is, in the order their tiles stand: the dock's, the photo's, then those without one. */
export const toolsInOrder = (): Tool[] =>
  ([SELECT, ...MAKING, ...PHOTO_GROUPS, ...WITH_VALUES] as const).flatMap(
    inGroup,
  );
