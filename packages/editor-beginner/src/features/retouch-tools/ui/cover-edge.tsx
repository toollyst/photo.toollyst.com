'use client';

import { useScreenRatio } from '@photo/editor';
import type { Cover, Size } from '@photo/engine';
import { useLayoutEffect, useRef } from 'react';

import type { XY } from '../../../shared/lib/stage/drag-on-stage';
import { useBox } from '../../../shared/lib/use/use-box';

/** No line is drawn finer than on so many pixels. */
const MOST = 4096;
/** Every way round, for a line outside of what is covered. */
const ROUND = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => (i * Math.PI) / 4);

/** The line round what is covered, and round where it is taken from, `by` pixels away. */
export function CoverEdge({
  cover,
  frame,
  by,
}: {
  cover: Cover;
  frame: Size;
  by: XY | null;
}) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const size = useBox(box);
  const ratio = useScreenRatio();
  useLayoutEffect(() => {
    const context = canvas.current?.getContext('2d');
    if (!context || !canvas.current || !size?.width) return;
    const fits = Math.min(
      1,
      MOST / (Math.max(size.width, size.height) * ratio),
    );
    const scale = ratio * fits;
    const width = Math.round(size.width * scale);
    const height = Math.round(size.height * scale);
    canvas.current.width = width;
    canvas.current.height = height;
    const line = new OffscreenCanvas(width, height);
    const on = line.getContext('2d');
    if (!on) return;
    const { x, y, width: across, height: down } = cover.box;
    const place = (left: number, top: number) =>
      on.drawImage(
        cover.canvas,
        x * width + left,
        y * height + top,
        across * width,
        down * height,
      );
    const round = (wide: number, color: string) => {
      on.globalCompositeOperation = 'source-over';
      on.clearRect(0, 0, width, height);
      for (const turn of ROUND) {
        place(Math.cos(turn) * wide * scale, Math.sin(turn) * wide * scale);
      }
      on.globalCompositeOperation = 'destination-out';
      place(0, 0);
      on.globalCompositeOperation = 'source-in';
      on.fillStyle = color;
      on.fillRect(0, 0, width, height);
      context.drawImage(line, 0, 0);
    };
    round(2.5, 'rgb(0 0 0 / 0.6)');
    round(1.5, 'white');
  }, [cover, size, ratio]);
  return (
    <div
      ref={box}
      aria-hidden="true"
      data-patch-edge
      className="pointer-events-none absolute inset-0"
    >
      <canvas ref={canvas} className="absolute inset-0 size-full" />
      {by ? <Taken cover={cover} frame={frame} by={by} /> : null}
    </div>
  );
}

/** Where it is taken from: its box, and the way there. */
function Taken({
  cover: {
    box: { x, y, width, height },
  },
  frame,
  by,
}: {
  cover: Cover;
  frame: Size;
  by: XY;
}) {
  const at = {
    x: (x + width / 2) * frame.width,
    y: (y + height / 2) * frame.height,
  };
  const line = `M${at.x} ${at.y}l${by.x} ${by.y}`;
  return (
    <>
      <svg
        aria-hidden="true"
        viewBox={`0 0 ${frame.width} ${frame.height}`}
        preserveAspectRatio="none"
        className="absolute inset-0 size-full overflow-visible"
      >
        <path
          d={line}
          stroke="black"
          strokeOpacity={0.5}
          strokeWidth={3}
          vectorEffect="non-scaling-stroke"
        />
        <path
          d={line}
          stroke="white"
          strokeWidth={1.25}
          strokeDasharray="4 3"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <span
        data-patch-source
        style={{
          left: `${(100 * (at.x + by.x)) / frame.width}%`,
          top: `${(100 * (at.y + by.y)) / frame.height}%`,
        }}
        className="absolute size-3 -translate-1/2 rounded-full border-2 border-white bg-brand shadow-[0_0_0_1px_black]"
      />
    </>
  );
}
