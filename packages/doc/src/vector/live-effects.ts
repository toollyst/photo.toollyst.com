import {
  type BrushPiece,
  bentStrokeBoxOutline,
  boxToImage,
  brushOf,
  cornersMap,
  type Envelope,
  editRequest,
  FACE_SEAM,
  getLayerSpec,
  givenEffect,
  hasLiveEffects,
  identityWarp,
  imageToBox,
  isThreeD,
  layerBrushPieces,
  layerKindOf,
  layerMappedArt,
  liveBoxOutline,
  mapPath,
  materialize,
  normalizeEffects,
  normalizeWarp,
  outlineMap,
  type PathData,
  type Placement,
  type PuppetMode,
  pathExtent,
  pathInto,
  placementBounds,
  type Size,
  strokeGradientOf,
  threeDArtId,
  threeDBoxFaces,
  threeDSideArtId,
  type VectorEffect,
  type VectorEffectType,
  vectorArt,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument, Step } from '../document';
import { chained, type Edit, replaceStep, withoutSteps } from '../edit';
import { aloneJobs } from '../jobs';
import { changeList, type ListChange } from '../layers/list-change';
import { placePath } from '../layers/place';
import { inGroup, isStepLocked, isStepOn, PATH_TOOL } from '../read';
import { pathFits } from '../text/text-path';
import { fillShows, outlineOf, pathValues } from './paths';

/*
 * Illustrator's live effects and Envelope Distort as edits: a shape's or
 * path's effects (Effect › Distort & Transform, Path › Offset Path,
 * Stylize › Round Corners) added, changed, moved or taken away; an
 * envelope (a warp style, or a mesh) put on a shape, a path or text, or
 * taken off; and Expand Appearance, which bakes them into the outline of a
 * plain path. The effects and envelope are values on the layer, drawn
 * live (the engine's `liveOutline`), so until expanded they stay editable.
 * Expand Appearance also bakes a brushed outline (Window › Brushes) into
 * the paths its brush draws.
 */

/** No live effects and no envelope: what a baked outline keeps. */
export const NO_LIVE_EFFECTS = { effects: [], warp: 'none' } as const;

/** The step's first layer whose kind takes `prop`, with its tool. */
function layerTaking(step: Step | undefined, prop: string) {
  const tool = step ? getTool(step.toolId) : undefined;
  if (!step || !tool) return null;
  for (const layer of materialize(tool, step)) {
    if (getLayerSpec(layer.kind)?.props[prop]) return { tool, layer };
  }
  return null;
}

/** Whether a step takes live effects: a shape or a path. */
export const takesEffects = (step: Step | undefined) =>
  layerTaking(step, 'effects') !== null;

/** Whether a step takes an envelope: a shape, a path, or text (by a style). */
export const takesEnvelope = (step: Step | undefined) =>
  layerTaking(step, 'warp') !== null;

/** Whether a step takes Puppet Warp's pins: a shape or a path. */
export const takesPins = (step: Step | undefined) =>
  layerTaking(step, 'warpPins') !== null;

/** Whether a step's outline changes live: effects that draw, or an envelope that bends. */
export function hasLiveOutline(step: Step | undefined): boolean {
  const found = layerTaking(step, 'effects');
  return !!found && hasLiveEffects(found.layer.props);
}

/** Whether a step's outline is drawn by a brush: a shape or path with one, outlined. */
export function isBrushed(step: Step | undefined): boolean {
  const found = layerTaking(step, 'brushType');
  if (!found) return false;
  const { props } = found.layer;
  return (
    brushOf(props) !== 'none' &&
    (props.shape === 'line' || Number(props.strokeWidth) > 0)
  );
}

/**
 * Whether a step's outline is a gradient along or across it, drawn as
 * bands Expand Appearance and Outline stroke keep as paths of their colors.
 */
export function isBanded(step: Step | undefined): boolean {
  const found = layerTaking(step, 'strokeGradient');
  if (!found) return false;
  const { props } = found.layer;
  const mode = strokeGradientOf(props)?.mode;
  return (
    (mode === 'along' || mode === 'across') &&
    brushOf(props) === 'none' &&
    (props.shape === 'line' || Number(props.strokeWidth) > 0)
  );
}

/** What changes in an outline's live effects; places are from 0, the first applied. */
export type EffectsChange = ListChange<
  Partial<VectorEffect> & { type: VectorEffectType },
  Partial<VectorEffect>
>;

const EFFECT_LABELS: Record<EffectsChange['action'], string> = {
  add: 'Add effect',
  change: 'Change effect',
  duplicate: 'Duplicate effect',
  move: 'Move effect',
  remove: 'Remove effect',
  clear: 'Clear effects',
};

/** A list of effects after `change`, an outline's or those of one fill or outline of an appearance, and the place it touched; null when there is no such place. */
export const changedEffects = (
  list: readonly VectorEffect[],
  change: EffectsChange,
) =>
  changeList<VectorEffect, VectorEffect>(list, change, {
    make: (values, over) => {
      const made = givenEffect({ ...over, ...values });
      // What isn't given stays what it is, larger than any given or not.
      const kept = Object.entries(over ?? {}).filter(
        ([key]) => !(key in values),
      );
      return made && ({ ...made, ...Object.fromEntries(kept) } as VectorEffect);
    },
    full: (effect) => effect,
  });

/**
 * Changes a shape's or path's live effects (`change`), applied first to
 * last. One undo, except changes to one effect close together (a value
 * dragged), which merge into one. The result is the place of the effect
 * it touched (−1 when cleared). Null when the step takes none, the place
 * is not there, the list is full, or nothing would change.
 */
export function editEffects(
  photo: PhotoDocument,
  stepId: string,
  change: EffectsChange,
): Edit<number> | null {
  const step = photo.steps.find((each) => each.id === stepId);
  const found = layerTaking(step, 'effects');
  if (!step || !found) return null;
  const list = normalizeEffects(
    Array.isArray(found.layer.props.effects) ? found.layer.props.effects : [],
  );
  const made = changedEffects(list, change);
  if (!made || JSON.stringify(made.list) === JSON.stringify(list)) return null;
  const { tool, layer } = found;
  const next = {
    ...step,
    ...editRequest(tool, step, `${layer.id}.effects`, made.list),
  };
  return {
    label: EFFECT_LABELS[change.action],
    steps: photo.steps.map((each) => (each.id === stepId ? next : each)),
    selection: photo.selection,
    ...(change.action === 'change'
      ? { key: `effects:${stepId}:${change.index}`, live: true }
      : {}),
    result: made.index,
  };
}

/**
 * Puts an envelope on a shape, a path or text (Object › Envelope Distort:
 * Make with Warp, Make with Mesh, or four corners in perspective; or
 * Puppet Warp's pins, 0–1 of the box, on a shape or path), or
 * takes it off (null). One undo, a value dragged merging into one. Null when the
 * step takes no envelope (or not a mesh), the mesh is not one, or nothing
 * changes.
 */
export function envelopeDistort(
  photo: PhotoDocument,
  stepId: string,
  envelope: Envelope | null,
): Edit | null {
  const step = photo.steps.find((each) => each.id === stepId);
  const found = layerTaking(step, 'warp');
  if (!step || !found || isStepLocked(photo, step)) return null;
  const { tool, layer } = found;
  let values: Record<string, unknown>;
  if (!envelope) values = { warp: 'none' };
  else if ('mesh' in envelope) {
    const mesh = normalizeWarp(envelope.mesh);
    if (!mesh || !getLayerSpec(layer.kind)?.props.warpMesh) return null;
    values = { warp: 'mesh', warpMesh: mesh };
  } else if ('outline' in envelope) {
    if (
      !outlineMap(envelope.outline, envelope.within) ||
      !getLayerSpec(layer.kind)?.props.warpShape
    ) {
      return null;
    }
    values = {
      warp: 'object',
      warpShape: envelope.outline,
      warpWithin: envelope.within ?? identityWarp(2, 2),
    };
  } else if ('corners' in envelope) {
    const [tlx, tly, trx, try_, brx, bry, blx, bly] = envelope.corners;
    if (
      !cornersMap(envelope.corners) ||
      !getLayerSpec(layer.kind)?.props.warpMesh
    ) {
      return null;
    }
    values = {
      warp: 'perspective',
      warpMesh: {
        columns: 2,
        rows: 2,
        points: [tlx, tly, trx, try_, blx, bly, brx, bry],
      },
    };
  } else if ('pins' in envelope) {
    if (!envelope.pins.length || !getLayerSpec(layer.kind)?.props.warpPins) {
      return null;
    }
    values = {
      warp: 'puppet',
      warpPins: envelope.pins.map(({ from, to }) => ({
        erase: false,
        size: 1,
        points: [...from, ...to],
      })),
      warpPuppet: envelope.mode,
    };
  } else {
    values = {
      warp: envelope.style,
      warpBend: envelope.bend,
      warpHorizontal: envelope.horizontal ?? 0,
      warpVertical: envelope.vertical ?? 0,
      warpAxis: envelope.axis ?? 'horizontal',
    };
  }
  const changed = Object.entries(values).filter(
    ([key, value]) =>
      JSON.stringify(layer.props[key]) !== JSON.stringify(value),
  );
  if (!changed.length) return null;
  let next = step;
  for (const [key, value] of changed) {
    next = { ...next, ...editRequest(tool, next, `${layer.id}.${key}`, value) };
  }
  return {
    label: envelope ? 'Envelope distort' : 'Release envelope',
    steps: photo.steps.map((each) => (each.id === stepId ? next : each)),
    selection: photo.selection,
    key: `envelope:${stepId}`,
    live: true,
    result: undefined,
  };
}

/** A Puppet Warp pin on the picture: where it was put and where it is now, 0–1 of the photo. */
export type PuppetPin = { from: [number, number]; to: [number, number] };

/**
 * Illustrator's Puppet Warp on vector artwork: pins put on the picture
 * (0–1 of it), some moved, bend `ids` (shapes and paths, or a layer for
 * those on it) as one, each held by the pins as they fall in its own box
 * (`envelopeDistort`'s pins), so it stays vector and the pins stay values
 * to move again. `mode` as the puppet layer's. Null pins take it off. One
 * undo, a drag merging into one; the result is the steps bent. Null when
 * none of them takes it or nothing changes.
 */
export function puppetWarp(
  photo: PhotoDocument,
  ids: readonly string[],
  pins: readonly PuppetPin[] | null,
  frame: Size,
  mode: PuppetMode = 'rigid',
): Edit<string[]> | null {
  const wanted = new Set(ids);
  const bent = photo.steps.filter(
    (step) =>
      (wanted.has(step.id) ||
        [...wanted].some(
          (id) => photo.groups[id] && inGroup(photo, step, id),
        )) &&
      layerTaking(step, 'warpPins'),
  );
  const done: string[] = [];
  const edit = chained(
    photo,
    bent.map((step) => (now) => {
      const found = layerTaking(
        now.steps.find((each) => each.id === step.id),
        'warpPins',
      );
      const placement = found?.layer.props.placement as Placement | undefined;
      if (!found || !placement) return null;
      const inBox = (point: [number, number]): [number, number] => {
        const { x, y } = imageToBox(
          { x: point[0], y: point[1] },
          placement,
          frame,
        );
        return [x, y];
      };
      const made = envelopeDistort(
        now,
        step.id,
        pins?.length
          ? {
              pins: pins.map(({ from, to }) => ({
                from: inBox(from),
                to: inBox(to),
              })),
              mode,
            }
          : null,
      );
      if (made) done.push(step.id);
      return made;
    }),
  );
  if (!edit) return null;
  return {
    ...edit,
    label: pins?.length ? 'Puppet warp' : 'Release puppet warp',
    key: `puppet:${bent.map((step) => step.id).join(',')}`,
    live: true,
    result: done,
  };
}

/**
 * Object › Envelope Distort › Make with Top Object: the top one of `ids`
 * (a shape or path with a closed outline) becomes the envelope the others
 * (shapes and paths) bend into, together as one, and goes. Each keeps the
 * outline in its values (`warp: 'object'`), still editable; Release
 * (`envelopeDistort` with null) takes it off. One undo; the bent steps'
 * ids are the result. Null when there is no outline on top or nothing
 * under it to bend.
 */
export function makeWithTopObject(
  photo: PhotoDocument,
  ids: readonly string[],
): Edit<string[]> | null {
  // A layer's group id stands for what is on it.
  const picked = photo.steps.filter(
    (step) =>
      (ids.includes(step.id) ||
        (!!step.groupId && ids.includes(step.groupId))) &&
      isStepOn(photo, step) &&
      !isStepLocked(photo, step),
  );
  const top = picked.at(-1);
  // Its outline in 0–1 of the picture; any frame keeps those units.
  const unit = { width: 1, height: 1 };
  const shape = top ? outlineOf(top, unit) : null;
  if (!top || !shape?.path.some((part) => part.closed)) return null;
  const targets = picked.slice(0, -1).flatMap((step) => {
    const own = layerTaking(step, 'warpShape') ? outlineOf(step, unit) : null;
    return own ? [{ step, box: own.box }] : [];
  });
  if (!targets.length) return null;
  // The envelope's box: around all it bends.
  const bounds = targets.map(({ box }) => placementBounds(box, unit));
  const left = Math.min(...bounds.map((each) => each.x));
  const up = Math.min(...bounds.map((each) => each.y));
  const width = Math.max(...bounds.map((each) => each.x + each.width)) - left;
  const height = Math.max(...bounds.map((each) => each.y + each.height)) - up;
  if (!(width > 0 && height > 0)) return null;
  const inEnvelope = (x: number, y: number) => ({
    x: (x - left) / width,
    y: (y - up) / height,
  });
  const outline = shape.path.map(({ closed, points }) => ({
    closed,
    points: points.map(({ in: before, out, ...point }) => {
      const at = (p: { x: number; y: number }) => {
        const image = boxToImage(p, shape.box, unit);
        return inEnvelope(image.x, image.y);
      };
      return {
        ...at(point),
        ...(before ? { in: at(before) } : {}),
        ...(out ? { out: at(out) } : {}),
      };
    }),
  }));
  let now: PhotoDocument = photo;
  for (const { step, box } of targets) {
    const corners = [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ].flatMap(([x, y]) => {
      const at = boxToImage({ x, y }, box, unit);
      const where = inEnvelope(at.x, at.y);
      return [where.x, where.y];
    });
    const made = envelopeDistort(now, step.id, {
      outline,
      within: { columns: 2, rows: 2, points: corners },
    });
    if (made) now = { ...now, steps: made.steps };
  }
  if (now === photo) return null;
  return {
    label: 'Make with top object',
    steps: withoutSteps(now, [top.id]),
    selection: photo.selection,
    result: targets.map(({ step }) => step.id),
  };
}

/**
 * A piece (0–1 units of `box`) in a box of its own when it reaches out of
 * `box` (grown, moved): the part of `box` around it, turned, slanted and
 * mirrored as `box` is, so its points stay where they are. A piece within
 * `box` keeps it.
 */
function ownBox(
  piece: PathData,
  box: Placement,
  frame: Size,
): { path: PathData; placement: Placement } {
  const extent = pathExtent(piece);
  const within =
    extent.x >= -1e-3 &&
    extent.y >= -1e-3 &&
    extent.x + extent.width <= 1 + 1e-3 &&
    extent.y + extent.height <= 1 + 1e-3;
  if (within || !(extent.width > 0) || !(extent.height > 0)) {
    return { path: piece, placement: box };
  }
  const middle = boxToImage(
    { x: extent.x + extent.width / 2, y: extent.y + extent.height / 2 },
    box,
    frame,
  );
  const width = box.width * extent.width;
  const height = box.height * extent.height;
  return {
    path: pathInto(piece, extent),
    placement: {
      ...box,
      x: middle.x - width / 2,
      y: middle.y - height / 2,
      width,
      height,
    },
  };
}

/**
 * What a step's brush draws, in pixels of `frame`, its artwork found in
 * `photo` (as vectors): null when it paints (bristles, artwork that is a
 * picture) or draws nothing of its own.
 */
function brushPieces(
  photo: PhotoDocument,
  step: Step,
  frame: Size,
): BrushPiece[] | null {
  const found = layerTaking(step, 'brushType');
  const kind = layerKindOf(step.toolId);
  if (!found || !kind) return null;
  const art = (id: string) => vectorArt(aloneJobs(photo, id), frame);
  return layerBrushPieces(kind, found.layer.props, frame, art);
}

/** A piece a brush draws as a plain path's values: its paint, in its place. */
function brushPieceValues(
  props: Record<string, unknown>,
  piece: BrushPiece,
  frame: Size,
) {
  const placed = placePath(piece.path, frame);
  const short = Math.min(frame.width, frame.height) || 1;
  const { stroke } = piece;
  const width = stroke ? Math.round((stroke.width / short) * 10000) / 100 : 0;
  return {
    ...pathValues(props, placed.path, placed.placement),
    fillStyle: 'solid',
    fill: piece.fill.type === 'color' ? piece.fill.color : 'transparent',
    fillStops: [],
    fillRule: piece.fillRule,
    strokeWidth: width,
    ...(stroke
      ? {
          stroke: stroke.color,
          dash: 'solid',
          cap: stroke.cap ?? 'butt',
          join: stroke.join ?? 'miter',
          strokeAlign: stroke.align ?? 'center',
        }
      : {}),
    widthProfile: 'uniform',
    arrowStart: 'none',
    arrowEnd: 'none',
    brushType: 'none',
    appearance: [],
    ...NO_LIVE_EFFECTS,
    opacity:
      Math.round(Number(props.opacity ?? 100) * piece.opacity * 100) / 100,
  };
}

/**
 * A 3D object's Map Art as plain paths over its faces, each with its
 * paint, clipped to the front by a vector mask: what it draws. None when
 * it maps nothing; null when it maps a picture, or the object has a mask
 * of its own (the pieces would need two).
 */
function mappedArtSteps(
  photo: PhotoDocument,
  step: Step,
  props: Record<string, unknown>,
  frame: Size,
): Step[] | null {
  const found = layerTaking(step, 'threeDArt');
  const kind = layerKindOf(step.toolId);
  // On a side it may be hidden by the rest, which paths can't say.
  if (found && threeDSideArtId(found.layer.props)) return null;
  const id = found ? threeDArtId(found.layer.props) : null;
  if (!found || !kind || !id) return [];
  const art = (id: string) => vectorArt(aloneJobs(photo, id), frame);
  // Artwork drawn as a picture (text, an image) can't become paths.
  if (aloneJobs(photo, id)?.length && !art(id)) return null;
  const mapped = layerMappedArt(kind, found.layer.props, frame, art);
  if (!mapped) return null;
  const { pieces, clip } = mapped;
  if (!pieces.length || !clip) return [];
  if ((props.mask ?? 'none') !== 'none') return null;
  if (!pieces.every((piece) => pathFits(piece.path)) || !pathFits(clip)) {
    return null;
  }
  const maskPath = mapPath(clip, ({ x, y }) => ({
    x: x / frame.width,
    y: y / frame.height,
  }));
  return pieces.map((piece) =>
    replaceStep(step, PATH_TOOL, {
      ...brushPieceValues(props, piece, frame),
      threeD: 'none',
      mask: 'path',
      maskPath,
      maskFeather: 0,
      maskInvert: false,
    }),
  );
}

/**
 * Expand Appearance of a 3D object (Illustrator's Object › Expand
 * Appearance on 3D and Materials): each face a plain path in its lit
 * color, back to front, edged a hair in its own color as it draws so
 * faces meet with no seam, with the object's opacity, blend and mask, and
 * its Map Art's pieces over them, clipped to the front. A path keeps its
 * id for the first face, however many faces there are. Null when there
 * are none, or Map Art it can't keep as paths (a picture).
 */
function expandThreeD(
  photo: PhotoDocument,
  step: Step,
  { props, box, path }: NonNullable<ReturnType<typeof outlineOf>>,
  frame: Size,
): Edit<string[]> | null {
  const faces = threeDBoxFaces(
    props,
    path,
    { width: box.width * frame.width, height: box.height * frame.height },
    frame,
  );
  if (!faces.length || !faces.every((face) => pathFits(face.path))) {
    return null;
  }
  const short = Math.min(frame.width, frame.height) || 1;
  const seam = Math.round((FACE_SEAM / short) * 1e6) / 1e4;
  const made = faces.map((face, index) => {
    const placed = ownBox(face.path, box, frame);
    const values = {
      ...pathValues(props, placed.path, placed.placement),
      fillStyle: 'solid',
      fill: face.color,
      fillStops: [],
      fillRule: 'evenodd',
      stroke: face.color,
      strokeWidth: seam,
      dash: 'solid',
      cap: 'butt',
      join: 'round',
      strokeAlign: 'center',
      widthProfile: 'uniform',
      arrowStart: 'none',
      arrowEnd: 'none',
      brushType: 'none',
      appearance: [],
      threeD: 'none',
      ...NO_LIVE_EFFECTS,
    };
    return step.toolId === PATH_TOOL && index === 0
      ? { ...step, values: { ...step.values, ...values } }
      : replaceStep(step, PATH_TOOL, values);
  });
  const mapped = mappedArtSteps(photo, step, props, frame);
  if (!mapped) return null;
  made.push(...mapped);
  const top = made[made.length - 1];
  return {
    label: 'Expand appearance',
    steps: photo.steps.flatMap((each) => (each.id === step.id ? made : [each])),
    selection: { kind: 'step', stepId: top.id },
    result: made.map((each) => each.id),
  };
}

/**
 * Expand Appearance: a shape's or path's live effects and envelope baked
 * into plain paths that draw the same (`frame` is the picture the layers
 * draw on, in pixels; lengths in % depend on it): each piece the effects
 * make (Transform's copies) a path of its own in its place (in a box of
 * its own when it reaches out of the layer's), bottom first,
 * with its fill, outline, opacity, blend and mask, and no effects or
 * envelope. A path keeps its id for the first piece. A brushed outline's
 * brush is baked too: what it draws (a calligraphic nib's outline, every
 * copy or tile of its artwork's outlines with their paint) as paths over
 * the rest, which keeps its fill without an outline (and goes when it
 * fills nothing). One undo; the result is the paths' ids. Null when
 * nothing is live or brushed (or the brush paints: bristles, artwork that
 * is a picture), it is locked, or nothing would be left (an outline shrunk
 * away).
 */
export function expandAppearance(
  photo: PhotoDocument,
  stepId: string,
  frame: Size,
): Edit<string[]> | null {
  const step = photo.steps.find((each) => each.id === stepId);
  if (!step || isStepLocked(photo, step)) return null;
  const solid = outlineOf(step, frame);
  if (solid && isThreeD(solid.props)) {
    return expandThreeD(photo, step, solid, frame);
  }
  const live = hasLiveOutline(step);
  const brushed =
    isBrushed(step) || isBanded(step) ? brushPieces(photo, step, frame) : null;
  if (!live && !brushed) return null;
  if (brushed && !brushed.every((piece) => pathFits(piece.path))) return null;
  const outline = outlineOf(step, frame);
  if (!outline) return null;
  const { props, box, path } = outline;
  const isPath = step.toolId === PATH_TOOL;
  // A brushed outline's own paths keep their fill, not the outline.
  const unbrushed = brushed ? { strokeWidth: 0, brushType: 'none' } : {};
  const keepsOwn =
    !brushed ||
    fillShows(props) ||
    (Array.isArray(props.appearance) && props.appearance.length > 0);
  let own: Step[] = [];
  if (keepsOwn && live) {
    const pieces = liveBoxOutline(
      props,
      path,
      { width: box.width * frame.width, height: box.height * frame.height },
      frame,
    );
    if (!pieces?.length || !pieces.every(pathFits)) return null;
    own = pieces.map((piece, index) => {
      const placed = ownBox(piece, box, frame);
      const values = {
        ...pathValues(props, placed.path, placed.placement),
        // A shape fills all its outline covers, as it did.
        ...(isPath ? {} : { fillRule: 'nonzero' }),
        // A line draws at least a hairline; the path only its outline.
        ...(props.shape === 'line'
          ? { strokeWidth: Math.max(Number(props.strokeWidth) || 0, 0.1) }
          : {}),
        ...NO_LIVE_EFFECTS,
        ...unbrushed,
      };
      return isPath && index === 0
        ? { ...step, values: { ...step.values, ...values } }
        : replaceStep(step, PATH_TOOL, values);
    });
  } else if (keepsOwn) {
    own = [{ ...step, values: { ...step.values, ...unbrushed } }];
  }
  // Distort Appearance: the stroke bent with the outline, filled in its color.
  const bentStroke = brushed
    ? null
    : bentStrokeBoxOutline(
        props,
        path,
        { width: box.width * frame.width, height: box.height * frame.height },
        frame,
        props.shape !== 'line',
      );
  if (bentStroke?.length) {
    const whole = bentStroke.flat();
    if (!pathFits(whole)) return null;
    const placed = ownBox(whole, box, frame);
    own = [
      ...own.map((each) => ({
        ...each,
        values: { ...each.values, strokeWidth: 0 },
      })),
      replaceStep(step, PATH_TOOL, {
        ...pathValues(props, placed.path, placed.placement),
        fill: props.stroke,
        fillStyle: 'solid',
        fillRule: 'nonzero',
        strokeWidth: 0,
        appearance: [],
        ...NO_LIVE_EFFECTS,
      }),
    ];
  }
  const painted = (brushed ?? []).map((piece) =>
    replaceStep(step, PATH_TOOL, brushPieceValues(props, piece, frame)),
  );
  const made = [...own, ...painted];
  if (!made.length) return null;
  const top = made[made.length - 1];
  return {
    label: 'Expand appearance',
    steps: photo.steps.flatMap((each) => (each.id === stepId ? made : [each])),
    selection: { kind: 'step', stepId: top.id },
    result: made.map((each) => each.id),
  };
}
