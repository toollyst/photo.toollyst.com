'use client';

import { TRACK_GAP, worldOf } from '@photo/doc';
import {
  useCollectionsStore,
  useLocale,
  useScreenRatio,
  useT,
} from '@photo/editor';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { keptPlace } from '../../../shared/lib/kept-place';
import { useMap } from '../../../shared/model/map';
import {
  type Dot,
  drawDots,
  drawGlobe,
  drawLand,
  drawRing,
  drawTrack,
  inkOf,
  type MapInk,
} from '../lib/draw';
import { loadLand, type Shore } from '../lib/land';
import { drawStreets, type Streets } from '../lib/streets';
import { useDark } from '../lib/use-dark';

export type StreetsState = 'off' | 'coming' | 'shown' | 'failed';

/** The streets' own element, under the dots; gone when they are turned off. */
function StreetsUnder({ onState }: { onState: (state: StreetsState) => void }) {
  const element = useRef<HTMLDivElement>(null);
  const isDark = useDark();
  const language = useLocale();
  // Asked again each time the network is back.
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    const again = () => setTurn((now) => now + 1);
    window.addEventListener('online', again);
    return () => window.removeEventListener('online', again);
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: another turn draws them again
  useEffect(() => {
    const over = new AbortController();
    const { view } = useMap.getState();
    if (!element.current || !view) return;
    // An element each: one that fades in never shows the one before it half gone.
    const own = document.createElement('div');
    own.className = 'absolute inset-0 [&_canvas]:absolute [&_canvas]:inset-0';
    element.current.append(own);
    let streets: Streets | null = null;
    onState('coming');
    drawStreets(own, view, { isDark, language }, onState, over.signal).then(
      (drawn) => {
        if (over.signal.aborted) {
          drawn.remove();
          return;
        }
        streets = drawn;
        const { view: now } = useMap.getState();
        if (now) drawn.show(now);
      },
      () => {
        if (!over.signal.aborted) onState('failed');
      },
    );
    const stop = useMap.subscribe((now, before) => {
      if (now.size !== before.size) streets?.resize();
      if (now.view && now.view !== before.view) streets?.show(now.view);
    });
    return () => {
      over.abort();
      stop();
      streets?.remove();
      own.remove();
    };
  }, [isDark, language, turn, onState]);
  useEffect(() => () => onState('off'), [onState]);
  return <div ref={element} aria-hidden className="absolute inset-0" />;
}

/** A canvas as sharp as the screen, drawn each time `draw` or the map changes. */
function useDrawn(
  draw: (context: CanvasRenderingContext2D, ink: MapInk) => void,
) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const ratio = useScreenRatio();
  const isDark = useDark();
  // biome-ignore lint/correctness/useExhaustiveDependencies: another theme, other colours
  useLayoutEffect(() => {
    const element = canvas.current;
    if (!element) return;
    let frame = 0;
    let ink: MapInk | null = null;
    const paint = () => {
      frame = 0;
      const { size } = useMap.getState();
      const width = Math.round(size.width * ratio);
      const height = Math.round(size.height * ratio);
      if (element.width !== width) element.width = width;
      if (element.height !== height) element.height = height;
      const context = element.getContext('2d');
      if (!context || !width) return;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, size.width, size.height);
      ink ??= inkOf(element);
      draw(context, ink);
    };
    // Now, in the frame that changed it; the map's moves, once a frame.
    paint();
    const stop = useMap.subscribe(() => {
      frame ||= requestAnimationFrame(paint);
    });
    return () => {
      stop();
      cancelAnimationFrame(frame);
    };
  }, [draw, ratio, isDark]);
  return canvas;
}

/** What is under the photos: the app's own land and globe, or the streets. */
function World({ isUnder }: { isUnder: boolean }) {
  const [shores, setShores] = useState<Shore[]>([]);
  useEffect(() => {
    void loadLand().then(setShores, () => {});
  }, []);
  const canvas = useDrawn(
    useMemo(
      () => (context, ink) => {
        const { view, size } = useMap.getState();
        if (!view || isUnder) return;
        drawLand(context, shores, view, size, ink);
        drawGlobe(context, view, size, ink);
      },
      [shores, isUnder],
    ),
  );
  return (
    <canvas ref={canvas} aria-hidden className="absolute inset-0 size-full" />
  );
}

/** Everything the map draws: the world or its streets, the places kept, a track, and the photos. */
export function Ground({
  dots,
  ghosts,
  picked,
}: {
  dots: readonly Dot[];
  /** Where a track would put photos. */
  ghosts: readonly Dot[];
  picked: ReadonlySet<string>;
}) {
  const t = useT();
  const streets = useMap((s) => s.streets);
  const [state, setState] = useState<StreetsState>('off');
  const collections = useCollectionsStore((s) => s.collections);
  const points = useMap((s) => s.track?.points);
  const line = useMemo(() => {
    const all = new Float64Array((points?.length ?? 0) * 3);
    points?.forEach((point, i) => {
      const { x, y } = worldOf(point);
      all.set([x, y, point.at], i * 3);
    });
    return all;
  }, [points]);
  const kept = useMemo(
    () =>
      (collections ?? []).flatMap((collection) => {
        const place = keptPlace(collection);
        return place
          ? [{ id: collection.id, name: collection.name, place }]
          : [];
      }),
    [collections],
  );
  const lines = useDrawn(
    useMemo(
      () => (context, ink) => {
        const { view, size, saving } = useMap.getState();
        if (!view) return;
        for (const { id, name, place } of kept) {
          // While it is changed, it is the one in the middle.
          if (saving?.id === id) continue;
          drawRing(context, view, size, place, name, false, ink);
        }
        if (line.length) drawTrack(context, view, size, line, TRACK_GAP, ink);
        if (saving) {
          const { latitude, longitude } = view;
          const place = { latitude, longitude, km: saving.km };
          drawRing(context, view, size, place, saving.name, true, ink);
        }
      },
      [line, kept],
    ),
  );
  const photos = useDrawn(
    useMemo(
      () => (context, ink) => {
        const { view, size, pointed } = useMap.getState();
        if (!view) return;
        drawDots(context, view, size, dots, ghosts, picked, pointed, ink);
      },
      [dots, ghosts, picked],
    ),
  );
  return (
    <>
      <World isUnder={streets && state === 'shown'} />
      {streets ? <StreetsUnder onState={setState} /> : null}
      <canvas
        ref={lines}
        aria-hidden
        className="pointer-events-none absolute inset-0 size-full"
      />
      <canvas
        ref={photos}
        aria-hidden
        data-map-photos={dots.length}
        data-map-streets={state}
        className="pointer-events-none absolute inset-0 size-full"
      />
      {streets && state === 'failed' ? (
        <p
          role="status"
          className="pointer-events-none absolute bottom-10 left-1/2 m-0 max-w-[90%] -translate-x-1/2 rounded-lg bg-popover px-3 py-1.5 text-center text-xs text-popover-foreground shadow-float"
        >
          {t('The streets don’t come now. Everything else works.')}
        </p>
      ) : null}
    </>
  );
}
