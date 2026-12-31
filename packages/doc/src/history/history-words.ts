import { fieldSpec, sameData, type Translate } from '@photo/engine';
import { changeText, getTool, settingGroups } from '@photo/engine-tools';
import type { PhotoDocument, Step } from '../document';
import { sameArea, sameKept } from '../edit';
import { layerName } from '../layers/layer-name';
import { ownStepsOf } from '../photo/own-steps';
import { CROP_TOOL, photoSideRank, TURN_TOOL } from '../photo/photo-side';
import { stepZone } from '../read';
import { stepLayers } from '../step-layers';
import { diffDocuments } from './diff';

/*
 * What an entry of the history did, in a line: which value, from what to
 * what, rather than the layer's settings alone. Worked out from the photo
 * before and after it, so the entry keeps no words, and says them in the
 * language of whoever reads.
 */

type Steps = Pick<PhotoDocument, 'steps' | 'groups'> & Partial<PhotoDocument>;

/** One edit of a photo, as its history keeps it. */
export type Edited = { label: string; before: Steps; after: Steps };

/** How a panel of the photo's own values calls one of them: its name where the layer's says too little, its group's, and where it starts there. */
export type OwnWords = { name?: string; group?: string; start?: unknown };

type Said = {
  t: Translate;
  own?: (toolId: string, key: string) => OwnWords | undefined;
};

/** Edits by name with something in the name: what they are called, and what in them has a name of its own. */
const NAMED = [
  // Before `Lock {name}`, which they are too.
  'Lock the place of {name}',
  'Unlock the place of {name}',
  'Lock what is on {name}',
  'Unlock what is on {name}',
  'Lock the clear parts of {name}',
  'Unlock the clear parts of {name}',
  'Link {name}',
  'Unlink {name}',
  'Action {name}',
  '{name} settings',
  '{name} strokes',
  '{name} stroke',
  'Add {name}',
  'Apply {name}',
  'Auto sync from {name}',
  'Copy steps from {name}',
  'Duplicate {name}',
  'Go back to {name}',
  'Group into {name}',
  'Hide {name}',
  'Import {name}',
  'Keep inside {name}',
  'Lock {name}',
  'Mark {name}',
  'Mix {name} on its own',
  'Mix {name}',
  'Move {name}',
  'New {name}',
  'Pass through {name}',
  'Paste edits from {name}',
  'Paste {name}',
  'Preset {name}',
  'Rasterize {name}',
  'Redefine {name}',
  'Remove {name}',
  'Rename {name}',
  'Reset {name}',
  'Show only {name}',
  'Show {name}',
  'Sync settings from {name}',
  'Ungroup {name}',
  'Unlock {name}',
  '{name} changes by {who}',
].map((text) => ({
  text,
  /** The name's places are whatever stands there. */
  at: new RegExp(`^${text.replace(/\{(\w+)\}/g, '(?<$1>.+)')}$`),
}));

/** The names an edit's label may have a place for: their texts, for whoever says them in another language. */
export const NAMED_LABELS: readonly string[] = NAMED.map(({ text }) => text);

/** A name the app gave, in the reader's language, one it numbered too ("Snapshot 3"); a name people gave stays theirs. */
export function nameWords(name: string, t: Translate): string {
  const whole = t(name);
  if (whole !== name) return whole;
  const [, layers] = name.match(/^(\d+) layers$/) ?? [];
  if (layers) return t('{count} layers', { count: layers });
  const [, word, number] = name.match(/^(.+) (\d+)$/) ?? [];
  const said = word && t(word);
  return said && said !== word ? `${said} ${number}` : name;
}

/** The context the names of edits are said in, where the word alone means something else. */
const EDIT = 'edit';

/**
 * An edit's label (English, as `Edit.label` is) in the reader's language:
 * said whole, else as one with a name in it, that name said too when it is
 * one of ours. A name people gave stays theirs.
 */
export function labelWords(label: string, t: Translate): string {
  const whole = t(label, undefined, EDIT);
  if (whole !== label) return whole;
  // Several made as one: each by its own name.
  const each = label.split(', ');
  if (each.length > 1) {
    const said = each.map((one) => labelWords(one, t));
    if (said.every((one, i) => one !== each[i])) return said.join(', ');
  }
  for (const { text, at } of NAMED) {
    const found = label.match(at)?.groups;
    if (!found) continue;
    const names = Object.fromEntries(
      Object.entries(found).map(([place, name]) => [place, nameWords(name, t)]),
    );
    return t(text, names, EDIT);
  }
  return label;
}

/** What edits a script made as one are called: how many, and whose. */
export const changesBy = (count: number, who: string) =>
  `${count} changes by ${who}`;

const isSeveral = (label: string) => /^\d+ changes by /.test(label);

/** Labels that only say which layer was set, and nothing of what about it. */
const saysLayerOnly = (label: string) =>
  / settings$|^Reset( |$)|^Add |^Light and color$|^Camera RAW$|^Straighten$/.test(
    label,
  ) || isSeveral(label);

type Touched = { step: Step; before: Step | null; after: Step | null };

/** The value names of a layer in the order its form has them. */
const inOrder = (toolId: string, keys: readonly string[]): string[] => {
  const order = settingGroups(toolId.replace('layer:', '')).flatMap(
    (group) => group.keys,
  );
  const at = (key: string) => {
    const index = order.indexOf(key);
    return index < 0 ? order.length : index;
  };
  return [...keys].sort((a, b) => at(a) - at(b));
};

/** What a step's layer has now. */
const propsOf = (step: Step | null) =>
  (step && (stepLayers(step)?.[0]?.props as Record<string, unknown>)) ?? null;

/** What an entry of the history did, in the reader's language. */
export function historyWords(entry: Edited, said: Said): string {
  const { t } = said;
  return (
    (saysLayerOnly(entry.label) && valueWords(entry, said)) ||
    labelWords(entry.label, t)
  );
}

/** The one layer an edit set values of; null when it did anything else, or to more than one. */
function touchedOf({ label, before, after }: Edited): Touched | null {
  const { added, edited, removed, moved, ...groups } = diffDocuments(
    before,
    after,
  );
  const was = new Map(before.steps.map((step) => [step.id, step]));
  const all: Touched[] = [
    ...added.map((step) => ({ step, before: null, after: step })),
    ...edited.map(({ step }) => ({
      step,
      before: was.get(step.id) ?? null,
      after: step,
    })),
    ...removed.map((step) => ({ step, before: step, after: null })),
  ];
  if (isSeveral(label)) {
    const more =
      Object.values({ moved, ...groups }).some((each) => each.length) ||
      !sameArea(before, after) ||
      !sameKept(before, after);
    return all.length === 1 && !more ? all[0] : null;
  }
  // The photo moved: what is laid over it only went with it, and a crop that
  // is still there with a turn of the photo under it (`keepFrame`).
  const canvas = all.filter(({ step }) => stepZone(step) === 'canvas');
  const turned = canvas.some(({ step }) => step.toolId === TURN_TOOL);
  const things = turned
    ? canvas.filter(({ step, after }) => step.toolId !== CROP_TOOL || !after)
    : canvas.length
      ? canvas
      : all;
  return things.length === 1 ? things[0] : null;
}

function valueWords(entry: Edited, { t, own }: Said): string | null {
  const touched = touchedOf(entry);
  if (!touched) return null;
  const { step, before, after } = touched;
  const { toolId } = step;
  const tool = getTool(toolId);
  if (!tool) return null;
  // Something else was added, and the layer only changed with it: a page, and the canvas for it.
  if (entry.label.startsWith('Add ') && entry.label !== `Add ${tool.name}`) {
    return null;
  }
  // A crop taken off: its name alone is what putting one on is called.
  if (toolId === CROP_TOOL && !after) return null;
  const photo = after ? entry.after : entry.before;
  // A crop, a turn or a size: the photo's, but no value of its panel.
  const onCanvas = stepZone(step) === 'canvas' && !photoSideRank(step);
  const isOwn =
    !onCanvas && ownStepsOf(photo, toolId).some(({ id }) => id === step.id);
  // A layer that came or went is what happened; the photo's own only holds a value.
  if (!(before && after) && !isOwn && !onCanvas) return null;

  const words = (key: string) => (isOwn && own?.(toolId, key)) || undefined;
  const [from, to] = [propsOf(before), propsOf(after)];
  const at = (props: Record<string, unknown> | null, key: string) =>
    props ? props[key] : (words(key)?.start ?? fieldSpec(tool, key).default);
  const keys = inOrder(
    toolId,
    Object.keys(tool.fields).filter(
      (key) => !sameData(at(from, key), at(to, key)),
    ),
  );
  if (!keys.length) return null;
  const change = (key: string) =>
    changeText(fieldSpec(tool, key), at(from, key), at(to, key), t);
  const first = keys.find((key) => change(key) !== null) ?? keys[0];
  const changed = change(first);
  const layer = nameWords(
    isOwn || onCanvas ? tool.name : layerName(photo, step),
    t,
  );
  // Nothing to read about it: a crop's frame, a LUT put on.
  if (!changed && onCanvas) return layer;
  if (!changed && !(before && after)) return null;

  const known = words(first);
  const name = t(known?.name ?? fieldSpec(tool, first).label);
  const on = isOwn || onCanvas ? '' : `${layer} · `;
  if (keys.length === 1) return `${on}${name}${changed ? ` ${changed}` : ''}`;
  const more = t('{value} and {count} more', {
    value: name,
    count: keys.length - 1,
  });
  const group = known?.group && t(known.group, undefined, 'group');
  return `${group ? `${group} · ` : on}${more}`;
}
