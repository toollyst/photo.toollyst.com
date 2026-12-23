import {
  type AnyTool,
  type FormValues,
  isFieldVisible,
  layerKindOf,
  materialize,
  valuesOf,
} from '@photo/engine';
import { type SettingGroup, settingGroups } from '@photo/engine-tools';

/** The groups of a layer's settings with those that show, given its values. */
export function shownGroups(tool: AnyTool, values: FormValues): SettingGroup[] {
  const request = { toolId: tool.id, values };
  const all = valuesOf(tool, request);
  const layers = materialize(tool, request);
  return settingGroups(layerKindOf(tool.id) ?? '')
    .map((group) => ({
      ...group,
      keys: group.keys.filter((key) => isFieldVisible(tool, key, all, layers)),
    }))
    .filter((group) => group.keys.length);
}

/** The groups holding settings that show after a change and did not before. */
export function revealedGroups(
  tool: AnyTool,
  before: FormValues,
  after: FormValues,
): string[] {
  const shown = new Set(shownGroups(tool, before).flatMap(({ keys }) => keys));
  return shownGroups(tool, after)
    .filter(({ keys }) => keys.some((key) => !shown.has(key)))
    .map(({ id }) => id);
}
