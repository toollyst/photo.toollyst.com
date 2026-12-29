'use client';

import {
  fittedToMusic,
  type PrintPhoto,
  type SlideshowSettings,
  slideAt,
  slideshowLength,
} from '@photo/doc';
import { Button } from '@photo/ui/components/button';
import { Slider } from '@photo/ui/components/slider';
import { MaximizeIcon, PauseIcon, PlayIcon } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

import type { PageMaker } from '../../../features/print-photos';
import { useT } from '../../../shared/i18n';
import { Stage } from '../../../shared/ui/split-stage';
import type { PageView } from '../model/page-kinds';
import { PageSlots } from './page-slots';
import { PageStrip } from './page-strip';
import type { Makers } from './use-pages';

const clock = (seconds: number) => {
  const whole = Math.max(0, Math.round(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
};

const blackOf = ({ width, height }: PageView) => {
  const canvas = new OffscreenCanvas(
    Math.max(1, Math.round(width)),
    Math.max(1, Math.round(height)),
  );
  const context = canvas.getContext('2d', { alpha: false });
  context?.fillRect(0, 0, canvas.width, canvas.height);
  return canvas.transferToImageBitmap();
};

/** Slides as pictures for playing: those about to show drawn ahead, those past let go of. */
class Reel {
  private readonly drawn = new Map<number, ImageBitmap | null>();
  private line: Promise<unknown> = Promise.resolve();
  private isOver = false;

  constructor(
    private readonly slides: readonly PageView[],
    private readonly maker: PageMaker,
    private readonly onDrawn: () => void,
  ) {}

  /** Slide `index` when it is drawn, asked for when not. */
  at(index: number): ImageBitmap | null {
    const there = this.drawn.get(index);
    if (there !== undefined) return there;
    this.drawn.set(index, null);
    this.line = this.line.then(async () => {
      const slide = this.slides[index];
      if (this.isOver || !slide || !this.drawn.has(index)) return;
      const picture = await this.maker
        .draw(slide, (on) => on.picture())
        // One that cannot be drawn goes by black: the rest still plays.
        .catch(() => blackOf(slide));
      if (this.isOver || !this.drawn.has(index)) return picture.close();
      this.drawn.set(index, picture);
      this.onDrawn();
    });
    return null;
  }

  /** Only these and what is about to come stay. */
  keep(from: number) {
    for (const [index, picture] of this.drawn) {
      if (index >= from - 1 && index <= from + 3) continue;
      picture?.close();
      this.drawn.delete(index);
    }
  }

  close() {
    this.isOver = true;
    for (const picture of this.drawn.values()) picture?.close();
    this.drawn.clear();
  }
}

/** The slideshow as it plays, with its music: from any moment, on the whole screen too. */
export function SlideshowView({
  slides,
  small,
  settings: asked,
  photos,
  makers,
  music,
  at,
  onAt,
  onSwap,
  nameOf,
}: {
  slides: readonly PageView[];
  small: readonly PageView[];
  settings: SlideshowSettings;
  photos: readonly PrintPhoto[];
  makers: Makers | null;
  /** The music, and how long it is. */
  music: { url: string; seconds: number } | null;
  /** The slide looked at. */
  at: number;
  onAt: (index: number) => void;
  onSwap: (from: number, to: number) => void;
  nameOf: (index: number) => string;
}) {
  const t = useT();
  const settings = useMemo(
    () => (music ? fittedToMusic(asked, slides.length, music.seconds) : asked),
    [asked, slides.length, music],
  );
  const whole = slideshowLength(settings, slides.length);
  const { slide, fade } = settings;
  const startOf = (index: number) => index * (slide + fade);

  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const reel = useRef<Reel | null>(null);
  /** Where it is, in seconds. */
  const now = useRef(startOf(at));
  const [time, setTime] = useState(now.current);
  const [isPlaying, setPlaying] = useState(false);
  const [isWaiting, setWaiting] = useState(true);
  const draw = useRef<() => boolean>(() => false);

  // What is on the screen now: a slide, or one going into the next.
  draw.current = () => {
    const on = canvas.current;
    const context = on?.getContext('2d');
    const pictures = reel.current;
    if (!on || !context || !pictures || !slides.length) return false;
    const { from, to, mix } = slideAt(settings, slides.length, now.current);
    pictures.keep(from);
    const first = pictures.at(from);
    const next = to === null ? null : pictures.at(to);
    if (from + 1 < slides.length) pictures.at(from + 1);
    if (!first || (to !== null && !next)) return false;
    if (on.width !== first.width || on.height !== first.height) {
      on.width = first.width;
      on.height = first.height;
    }
    context.globalAlpha = 1;
    context.drawImage(first, 0, 0);
    if (next) {
      context.globalAlpha = mix;
      context.drawImage(next, 0, 0, on.width, on.height);
    }
    return true;
  };

  useEffect(() => {
    if (!makers) return;
    const made = new Reel(slides, makers.sharp, () =>
      setWaiting(!draw.current()),
    );
    reel.current = made;
    setWaiting(!draw.current());
    return () => {
      made.close();
      if (reel.current === made) reel.current = null;
    };
  }, [slides, makers]);

  // A slide picked in the row, while nothing plays, or a value changed.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the times are the settings'
  useEffect(() => {
    if (isPlaying) return;
    // Stopped within the slide looked at, it stays at that moment.
    if (slideAt(settings, slides.length, now.current).from !== at) {
      now.current = startOf(at);
      setTime(now.current);
    }
    setWaiting(!draw.current());
  }, [at, slide, fade, isPlaying]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: read as it plays
  useEffect(() => {
    if (!isPlaying) return;
    const sound = audio.current;
    let before = performance.now();
    let frame = 0;
    if (sound) {
      sound.volume = settings.musicVolume / 100;
      sound.currentTime = Math.min(now.current, music?.seconds ?? 0);
      if (now.current < (music?.seconds ?? 0))
        void sound.play().catch(() => {});
    }
    const step = (tick: number) => {
      const by = (tick - before) / 1000;
      before = tick;
      const isThere = draw.current();
      setWaiting(!isThere);
      if (isThere) {
        // Nothing goes on while a slide is still being drawn.
        if (sound?.paused && now.current < (music?.seconds ?? 0)) {
          void sound.play().catch(() => {});
        }
        now.current = Math.min(whole, now.current + by);
        setTime(now.current);
      } else sound?.pause();
      if (now.current >= whole) {
        now.current = 0;
        setTime(0);
        setPlaying(false);
        onAt(0);
        return;
      }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
      sound?.pause();
    };
  }, [isPlaying, whole, music, settings.musicVolume]);

  const shown = slideAt(settings, slides.length, time).from;
  const page = slides[shown];
  if (!page) return null;
  const pause = () => {
    setPlaying(false);
    onAt(shown);
  };
  return (
    <>
      <div ref={stage} className="flex min-h-0 flex-1 bg-background">
        <Stage
          width={page.width}
          height={page.height}
          isBusy={isWaiting}
          failed={null}
        >
          <canvas
            ref={canvas}
            data-slideshow={isPlaying ? 'playing' : 'paused'}
            className="absolute inset-0 block size-full bg-black"
          />
          {isPlaying ? null : (
            <PageSlots
              page={page}
              photos={photos}
              onSwap={onSwap}
              firstOn={(index) => slides[index]?.slots[0]?.photo ?? null}
            />
          )}
        </Stage>
      </div>
      {music ? (
        // biome-ignore lint/a11y/useMediaCaption: music has no words to show
        <audio ref={audio} src={music.url} preload="auto" />
      ) : null}
      <div className="flex min-h-9 items-center gap-2">
        <Button
          type="button"
          variant="secondary"
          size="icon-sm"
          aria-label={isPlaying ? t('Pause') : t('Play')}
          onClick={() => {
            if (isPlaying) return pause();
            if (now.current >= whole) now.current = 0;
            setPlaying(true);
          }}
          className="pointer-coarse:size-11"
        >
          {isPlaying ? <PauseIcon /> : <PlayIcon />}
        </Button>
        <Slider
          aria-label={t('Moment')}
          min={0}
          max={Math.max(0.1, whole)}
          step={0.1}
          value={[time]}
          onValueChange={(next) => {
            now.current = Number([next].flat()[0]);
            setTime(now.current);
            setPlaying(false);
            onAt(slideAt(settings, slides.length, now.current).from);
            setWaiting(!draw.current());
          }}
        />
        <span className="shrink-0 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
          {clock(time)} / {clock(whole)}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={t('On the whole screen')}
          onClick={() =>
            void stage.current
              ?.requestFullscreen()
              .then(() => setPlaying(true))
              .catch(() => {})
          }
          className="pointer-coarse:size-11"
        >
          <MaximizeIcon />
        </Button>
      </div>
      <PageStrip
        pages={small}
        maker={makers?.rough ?? null}
        at={shown}
        onAt={(index) => {
          setPlaying(false);
          now.current = startOf(index);
          setTime(now.current);
          setWaiting(!draw.current());
          onAt(index);
        }}
        nameOf={nameOf}
      />
    </>
  );
}
