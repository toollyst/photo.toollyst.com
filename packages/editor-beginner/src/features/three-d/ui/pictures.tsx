'use client';

import type { Step } from '@photo/doc';
import { layerFrame, type Photo } from '@photo/editor';
import {
  cubeSeen,
  defaultValues,
  getLayerSpec,
  type Placement,
  type Turn,
  threeDPicture,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { useEffect, useMemo, useRef } from 'react';

import { propsOfStep, type SolidKind, startOf } from '../model/solid';

/** On a screen of two pixels a point. */
const FINE = 2;

/** The values a kind is shown with on its button: the thing's own outline and color, turned as a new one is. */
function shownAs(photo: Photo, step: Step, kind: SolidKind) {
  const frame = layerFrame(photo);
  const own = propsOfStep(step);
  const at = own.placement as Placement | undefined;
  const isText = step.toolId === 'layer:text';
  const tool = getTool('layer:shape');
  // The letters come once it is made: until then, a shape in their color.
  const props: Record<string, unknown> = isText
    ? { ...(tool ? defaultValues(tool) : {}), shape: 'star', fill: own.color }
    : own;
  const placement = isText
    ? { x: 0, y: 0, width: 0.2, height: 0.2, rotation: 0 }
    : at;
  const { Depth, BevelWidth, BevelHeight } = startOf(placement, frame);
  const defaults = tool ? defaultValues(tool) : {};
  const plain = Object.fromEntries(
    Object.entries(props).filter(([key]) => !key.startsWith('threeD')),
  );
  return {
    layer: isText ? 'shape' : step.toolId.slice('layer:'.length),
    frame,
    props: {
      ...defaults,
      ...plain,
      placement,
      threeD: kind,
      threeDDepth: Depth,
      threeDBevelWidth: BevelWidth,
      threeDBevelHeight: BevelHeight,
    },
  };
}

/** The thing itself as a kind of 3D object, on the button that makes it one. */
export function KindPicture({
  photo,
  step,
  kind,
  side,
}: {
  photo: Photo;
  step: Step;
  kind: SolidKind;
  side: number;
}) {
  const own = useRef<HTMLCanvasElement>(null);
  const as = shownAs(photo, step, kind);
  // Drawn again only for another outline or color, not as it is turned.
  const said = JSON.stringify(as);
  const pixels = useMemo(() => {
    const { layer, frame, props } = JSON.parse(said) as typeof as;
    const spec = getLayerSpec(layer);
    return spec ? threeDPicture(spec, props, frame, side * FINE) : null;
  }, [said, side]);
  useEffect(() => {
    const context = own.current?.getContext('2d');
    context?.clearRect(0, 0, side * FINE, side * FINE);
    if (!pixels) return;
    context?.putImageData(
      new ImageData(
        pixels as Uint8ClampedArray<ArrayBuffer>,
        side * FINE,
        side * FINE,
      ),
      0,
      0,
    );
  }, [pixels, side]);
  return (
    <canvas
      ref={own}
      data-kind-picture={kind}
      width={side * FINE}
      height={side * FINE}
      style={{ width: side, height: side }}
    />
  );
}

/** A cube seen from a direction, its front filled. */
export const CubePicture = ({ turn }: { turn: Turn }) => (
  <svg
    aria-hidden="true"
    viewBox="-1.1 -1.1 2.2 2.2"
    className="size-7 fill-none stroke-current stroke-1 [&_*]:[vector-effect:non-scaling-stroke]"
  >
    {cubeSeen(turn).map(({ side, points }) => {
      const d = `M${points.map(({ x, y }) => `${x} ${y}`).join('L')}Z`;
      return (
        <path
          key={d}
          d={d}
          strokeLinejoin="round"
          className={side === 'front' ? 'fill-current/40' : undefined}
        />
      );
    })}
  </svg>
);
