import {
  type AnimationFrame,
  type FrameChange,
  getLayerSpec,
  layerKindOf,
  normalizeValue,
  valuesOf,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import type { PhotoDocument, Step } from '../document';
import { type Edit, toolStep } from '../edit';
import { sameData } from '../history/diff';
import { jobOf } from '../jobs';
import { transformSteps } from '../layers/transform';
import { isStepOn, ownStepOf, zoneSpans } from '../read';
import type { BakePlan } from '../retouch/bake';

/*
 * Photoshop's frame animation: frames kept on one Animation step among the
 * export settings (`layer:animation`), each how long it shows and how its
 * layers differ from the document (hidden or shown, moved, more or less
 * opaque). The document is what is edited; a frame is the document with
 * its changes (`frameDocument`), drawn by the render worker as a whole
 * picture (`framePlan`) when the animation is saved.
 */

export const ANIMATION_TOOL = 'layer:animation';

export type AnimationFormat = 'gif' | 'apng';

export type Animation = {
  frames: AnimationFrame[];
  /** Times it plays: 0 forever. */
  loop: number;
  format: AnimationFormat;
  dither: boolean;
};

const DEFAULT_DELAY = 500;

/** The photo's animation and its step, when it has frames and is on. */
export function animationOf(
  photo: PhotoDocument,
): { step: Step; animation: Animation } | null {
  const tool = getTool(ANIMATION_TOOL);
  if (!tool) return null;
  for (let i = photo.steps.length - 1; i >= 0; i--) {
    const step = photo.steps[i];
    if (step.toolId !== ANIMATION_TOOL || !isStepOn(photo, step)) continue;
    const values = valuesOf(tool, step);
    const frames = values.frames as AnimationFrame[];
    if (!frames.length) return null;
    return {
      step,
      animation: {
        frames,
        loop: Number(values.loop) || 0,
        format: values.format === 'apng' ? 'apng' : 'gif',
        dither: values.dither !== false,
      },
    };
  }
  return null;
}

/** Frames as the prop keeps them. */
function cleanFrames(frames: readonly AnimationFrame[]): AnimationFrame[] {
  const spec = getLayerSpec('animation')?.props.frames;
  return spec
    ? (normalizeValue(spec, frames) as AnimationFrame[])
    : [...frames];
}

/**
 * Sets the animation: its frames and how it is saved, on its step or a new
 * one after the export settings. No frames removes it. Null when nothing
 * changes.
 */
export function setAnimation(
  photo: PhotoDocument,
  change: Partial<Animation>,
  label = 'Animation',
): Edit | null {
  const tool = getTool(ANIMATION_TOOL);
  if (!tool) return null;
  const step = [...photo.steps]
    .reverse()
    .find((each) => each.toolId === ANIMATION_TOOL);
  const before = step ? valuesOf(tool, step) : null;
  const values = {
    ...(before ?? {}),
    ...change,
    frames: cleanFrames(
      change.frames ?? ((before?.frames as AnimationFrame[]) || []),
    ),
  };
  if (step) {
    if (sameData(values, before) && step.enabled) {
      return null;
    }
    return {
      label: values.frames.length ? label : 'Remove animation',
      steps: values.frames.length
        ? photo.steps.map((each) =>
            each.id === step.id
              ? {
                  ...each,
                  enabled: true,
                  values: { ...each.values, ...values },
                }
              : each,
          )
        : photo.steps.filter((each) => each.id !== step.id),
      selection: photo.selection,
      result: undefined,
    };
  }
  if (!values.frames.length) return null;
  return {
    label,
    steps: [...photo.steps, toolStep(tool, values, [])],
    selection: photo.selection,
    result: undefined,
  };
}

/** When each frame starts, in seconds, and at the end how long they all are; null when the photo has none. */
export function frameStarts(photo: PhotoDocument): number[] | null {
  const frames = animationOf(photo)?.animation.frames;
  if (!frames) return null;
  const starts = [0];
  for (const { delay } of frames) {
    starts.push(starts[starts.length - 1] + delay / 1000);
  }
  return starts;
}

const framesNow = (photo: PhotoDocument) =>
  animationOf(photo)?.animation.frames ?? [];

/**
 * A new frame at `at` (the end by default): a copy of frame `from` (the
 * one before it), or the document as it is. The first frame added to a
 * photo with none comes after a frame of the document as it is, as a new
 * Photoshop timeline starts. Its index.
 */
export function addFrame(
  photo: PhotoDocument,
  { at, from, delay }: { at?: number; from?: number; delay?: number } = {},
): Edit<number> | null {
  const frames = framesNow(photo);
  const start = frames.length
    ? frames
    : [{ delay: delay ?? DEFAULT_DELAY, changes: [] }];
  const place = Math.max(0, Math.min(start.length, at ?? start.length));
  const copy = start[from ?? place - 1];
  const frame: AnimationFrame = {
    delay: delay ?? copy?.delay ?? DEFAULT_DELAY,
    changes: structuredClone(copy?.changes ?? []),
  };
  const next = [...start.slice(0, place), frame, ...start.slice(place)];
  const edit = setAnimation(photo, { frames: next }, 'Add frame');
  return edit && { ...edit, result: place };
}

/** Removes frame `index`; the last one removes the animation. */
export function removeFrame(photo: PhotoDocument, index: number): Edit | null {
  const frames = framesNow(photo);
  if (!frames[index]) return null;
  return setAnimation(
    photo,
    { frames: frames.filter((_, i) => i !== index) },
    'Remove frame',
  );
}

/** Moves frame `from` to `to`. */
export function moveFrame(
  photo: PhotoDocument,
  from: number,
  to: number,
): Edit | null {
  const frames = [...framesNow(photo)];
  if (!frames[from] || from === to) return null;
  const [frame] = frames.splice(from, 1);
  frames.splice(Math.max(0, Math.min(frames.length, to)), 0, frame);
  return setAnimation(photo, { frames }, 'Move frame');
}

/**
 * Changes frame `index`: its delay, and how layers differ in it. Each
 * change merges into that layer's (a field set to null goes back to the
 * document's); a change with nothing but its id takes the layer's
 * differences away.
 */
export function setFrame(
  photo: PhotoDocument,
  index: number,
  {
    delay,
    changes = [],
  }: {
    delay?: number;
    changes?: (Pick<FrameChange, 'id'> & {
      hidden?: boolean | null;
      dx?: number | null;
      dy?: number | null;
      opacity?: number | null;
    })[];
  },
): Edit | null {
  const frames = framesNow(photo);
  const frame = frames[index];
  if (!frame) return null;
  const byId = new Map(frame.changes.map((change) => [change.id, change]));
  for (const { id, ...fields } of changes) {
    const keys = Object.keys(fields) as (keyof typeof fields)[];
    if (!keys.length) {
      byId.delete(id);
      continue;
    }
    const next: Record<string, unknown> = { ...(byId.get(id) ?? { id }) };
    for (const key of keys) {
      if (fields[key] === null || fields[key] === undefined) delete next[key];
      else next[key] = fields[key];
    }
    if (Object.keys(next).length > 1) byId.set(id, next as FrameChange);
    else byId.delete(id);
  }
  const changed: AnimationFrame = {
    delay: delay ?? frame.delay,
    changes: [...byId.values()],
  };
  return setAnimation(
    photo,
    { frames: frames.map((each, i) => (i === index ? changed : each)) },
    'Change frame',
  );
}

/** A layer's opacity in the document (a layer's own step's for a layer), 100 when it has none. */
export function opacityOf(photo: PhotoDocument, id: string): number {
  const step = photo.groups[id]
    ? ownStepOf(photo, id)
    : photo.steps.find((each) => each.id === id);
  const value = step?.values.opacity;
  return typeof value === 'number' ? value : 100;
}

/**
 * Photoshop's Tween: `count` frames between frames `from` and `to`, each
 * layer's place and opacity eased from one to the other. A layer shown in
 * one and hidden in the other fades in or out instead. Null with no
 * frames between to make.
 */
export function tweenFrames(
  photo: PhotoDocument,
  from: number,
  to: number,
  count: number,
): Edit<number[]> | null {
  const frames = framesNow(photo);
  const a = frames[from];
  const b = frames[to];
  const many = Math.round(count);
  if (!a || !b || from === to || many < 1) return null;
  const changeOf = (frame: AnimationFrame, id: string) =>
    frame.changes.find((change) => change.id === id);
  const ids = [
    ...new Set([...a.changes, ...b.changes].map((change) => change.id)),
  ];
  const isHidden = (change: FrameChange | undefined, id: string) => {
    if (change?.hidden !== undefined) return change.hidden;
    const group = photo.groups[id];
    const step = photo.steps.find((each) => each.id === id);
    return group ? !group.enabled : step ? !step.enabled : false;
  };
  // Each layer's two ends, read once for all the frames between.
  const ends = ids.map((id) => {
    const ca = changeOf(a, id);
    const cb = changeOf(b, id);
    const base = opacityOf(photo, id);
    const hiddenA = isHidden(ca, id);
    const hiddenB = isHidden(cb, id);
    const hidden =
      hiddenA && hiddenB
        ? true
        : hiddenA !== hiddenB || ca?.hidden === false || cb?.hidden === false
          ? false
          : undefined;
    return {
      id,
      base,
      hidden,
      opacityA: hiddenA ? 0 : (ca?.opacity ?? base),
      opacityB: hiddenB ? 0 : (cb?.opacity ?? base),
      dxA: ca?.dx ?? 0,
      dxB: cb?.dx ?? 0,
      dyA: ca?.dy ?? 0,
      dyB: cb?.dy ?? 0,
    };
  });
  const made: AnimationFrame[] = [];
  for (let k = 1; k <= many; k++) {
    const t = k / (many + 1);
    const changes: FrameChange[] = [];
    for (const end of ends) {
      const change: FrameChange = { id: end.id };
      if (end.hidden !== undefined) change.hidden = end.hidden;
      const opacity = end.opacityA + (end.opacityB - end.opacityA) * t;
      if (Math.abs(opacity - end.base) > 0.5) {
        change.opacity = Math.round(opacity);
      }
      const dx = end.dxA + (end.dxB - end.dxA) * t;
      const dy = end.dyA + (end.dyB - end.dyA) * t;
      if (dx) change.dx = Math.round(dx * 10000) / 10000;
      if (dy) change.dy = Math.round(dy * 10000) / 10000;
      if (Object.keys(change).length > 1) changes.push(change);
    }
    made.push({ delay: a.delay, changes });
  }
  // Between them in the order they play.
  const forward = from < to;
  const place = forward ? from + 1 : from;
  const ordered = forward ? made : [...made].reverse();
  const next = [...frames.slice(0, place), ...ordered, ...frames.slice(place)];
  const edit = setAnimation(photo, { frames: next }, 'Tween frames');
  return (
    edit && {
      ...edit,
      result: ordered.map((_, i) => place + i),
    }
  );
}

/** Sets a step's (or a layer's own step's) opacity, if it has one. */
export function withOpacity(step: Step, opacity: number): Step {
  const kind = layerKindOf(step.toolId);
  const spec = kind ? getLayerSpec(kind) : null;
  if (!spec || !('opacity' in step.values || spec.role === 'pixel')) {
    return step;
  }
  return { ...step, values: { ...step.values, opacity } };
}

/** The document as frame `index` shows it: its changes made. */
export function frameDocument(
  photo: PhotoDocument,
  index: number,
): PhotoDocument {
  const frame = framesNow(photo)[index];
  if (!frame) return photo;
  let steps = photo.steps;
  let groups = photo.groups;
  for (const change of frame.changes) {
    const group = groups[change.id];
    const isStep = steps.some((step) => step.id === change.id);
    if (!group && !isStep) continue;
    if (change.hidden !== undefined) {
      if (group) {
        groups = {
          ...groups,
          [change.id]: { ...group, enabled: !change.hidden },
        };
      } else {
        steps = steps.map((step) =>
          step.id === change.id ? { ...step, enabled: !change.hidden } : step,
        );
      }
    }
    if (change.opacity !== undefined) {
      const target = group ? ownStepOf({ steps }, change.id)?.id : change.id;
      steps = steps.map((step) =>
        step.id === target ? withOpacity(step, change.opacity as number) : step,
      );
    }
    if (change.dx || change.dy) {
      const moved = transformSteps({ ...photo, steps, groups }, [change.id], {
        from: { x: 0, y: 0, width: 1, height: 1 },
        to: { x: change.dx ?? 0, y: change.dy ?? 0, width: 1, height: 1 },
      });
      if (moved) steps = moved.steps;
    }
  }
  return { ...photo, steps, groups };
}

/** What the render worker draws for frame `index`: the whole picture as it shows it. */
export function framePlan(photo: PhotoDocument, index: number): BakePlan {
  const shown = frameDocument(photo, index);
  const [, end] = zoneSpans(shown).layer;
  return {
    under: shown.steps.slice(0, end).map((step) => jobOf(shown, step)),
    draw: [],
    clear: false,
  };
}
