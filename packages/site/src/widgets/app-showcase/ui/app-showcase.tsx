'use client';

import { Image, Link } from '@photo/editor/host';
import { useLocalePath, useT } from '@photo/editor/i18n';
import { cn } from '@photo/ui/lib/utils';
import {
  AiMark,
  DotOrb,
  DotWater,
  type SceneStep,
  SceneWords,
} from '@photo/ui-scene';
import {
  ArrowRightIcon,
  BlendIcon,
  CropIcon,
  HandIcon,
  ImageIcon,
  type LucideIcon,
  MousePointer2Icon,
  PlusIcon,
  Redo2Icon,
  ShapesIcon,
  SlidersHorizontalIcon,
  TypeIcon,
  Undo2Icon,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import {
  layersAt,
  RequestCard,
  type Sample,
  type SampleLayerKind,
  samplePath,
  stepImage,
} from '../../../entities/sample';

/** How long Claude works on a step before its picture shows. */
const WORK_MS = 1100;
/** How long a finished step stays before the next. */
const STEP_MS = 2400;
/** How long a finished sample stays before the next sample. */
const HOLD_MS = 3600;
/** The steps the words show: the one being done and the one before it. */
const RECENT = 2;

const LAYER_ICONS: Record<SampleLayerKind, LucideIcon> = {
  text: TypeIcon,
  shape: ShapesIcon,
  gradient: BlendIcon,
  adjust: SlidersHorizontalIcon,
};

/** The dock's tool a step uses, lit while Claude works with it. */
function toolOf(tool: string): string {
  const kind = tool.split(' · ')[1];
  if (kind === 'text') return 'text';
  if (kind === 'crop' || kind === 'resize') return 'crop';
  if (kind === 'shape' || kind === 'gradient') return 'add';
  if (kind) return 'adjust';
  return 'select';
}

const DOCK: { id: string; icon: LucideIcon }[][] = [
  [
    { id: 'select', icon: MousePointer2Icon },
    { id: 'hand', icon: HandIcon },
  ],
  [
    { id: 'add', icon: PlusIcon },
    { id: 'text', icon: TypeIcon },
    { id: 'adjust', icon: SlidersHorizontalIcon },
    { id: 'crop', icon: CropIcon },
  ],
  [
    { id: 'undo', icon: Undo2Icon },
    { id: 'redo', icon: Redo2Icon },
  ],
];

// The window settles flat as it scrolls into view; without scroll-driven
// animations, or with less motion, it is simply flat.
const CSS = `
@keyframes site-window-settle {
  from { transform: perspective(2200px) rotateX(16deg) scale(0.92); }
}
.site-window-settle {
  transform-origin: 50% 0;
  animation: site-window-settle linear both;
  animation-timeline: view();
  animation-range: entry 10% cover 42%;
}
@media (prefers-reduced-motion: reduce) {
  .site-window-settle { animation: none; }
}
@supports not (animation-timeline: view()) {
  .site-window-settle { animation: none; }
}
`;

/**
 * The Mac app, as a picture that plays: Claude works through each sample
 * in the window as it was recorded (the request, kept in sight; what it
 * said, the tool it called, the layer it added and the picture after it), then the next
 * sample. Under the window, the samples to pick and the way to watch the
 * whole replay. The window is the app's dark look; it starts on the first
 * sample's first step, as the static page draws it, and plays after mount
 * unless the reader asked for less motion. Off screen it waits.
 */
export function AppShowcase({ samples }: { samples: readonly Sample[] }) {
  const t = useT();
  const path = useLocalePath();
  const body = useRef<HTMLDivElement>(null);
  const tabs = useRef<HTMLFieldSetElement>(null);
  const [at, setAt] = useState({ sample: 0, step: 0 });

  // On a phone the samples are one row that scrolls sideways: keep the one
  // playing in it (the row only, never the page).
  useEffect(() => {
    const row = tabs.current;
    const tab = row?.children[at.sample] as HTMLElement | undefined;
    if (!row || !tab || row.scrollWidth <= row.clientWidth) return;
    const left = tab.offsetLeft - row.offsetLeft;
    if (
      left >= row.scrollLeft &&
      left + tab.offsetWidth <= row.scrollLeft + row.clientWidth
    )
      return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    row.scrollTo({ left: left - 12, behavior: still ? 'auto' : 'smooth' });
  }, [at.sample]);
  const [working, setWorking] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [seen, setSeen] = useState(true);

  useEffect(() => {
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches)
      setPlaying(true);
    const element = body.current;
    if (!element) return;
    const watch = new IntersectionObserver((entries) =>
      setSeen(entries.some((entry) => entry.isIntersecting)),
    );
    watch.observe(element);
    return () => watch.disconnect();
  }, []);

  const sample = samples[at.sample];
  const last = sample.steps.length - 1;

  // A step: Claude works on it (its words, a spinner), then its picture.
  useEffect(() => {
    if (!playing || !seen) return;
    if (working) {
      const timer = window.setTimeout(() => setWorking(false), WORK_MS);
      return () => window.clearTimeout(timer);
    }
    const done = at.step >= last;
    const timer = window.setTimeout(
      () => {
        setAt(
          done
            ? { sample: (at.sample + 1) % samples.length, step: 0 }
            : { sample: at.sample, step: at.step + 1 },
        );
        setWorking(!done);
      },
      done ? HOLD_MS : STEP_MS,
    );
    return () => window.clearTimeout(timer);
  }, [playing, seen, working, at, last, samples.length]);

  const choose = (index: number) => {
    setAt({ sample: index, step: 0 });
    setWorking(false);
  };

  const step = sample.steps[at.step];
  // The picture is the last finished step's.
  const pictured = working ? Math.max(0, at.step - 1) : at.step;
  const layers = layersAt(sample, pictured);
  const recent: SceneStep[] = sample.steps
    .slice(Math.max(0, at.step - RECENT + 1), at.step + 1)
    .map((done, index, shown) => ({
      id: `${sample.id}:${at.step - shown.length + 1 + index}`,
      name: t(done.name),
      tool: done.tool,
      state: working && index === shown.length - 1 ? 'working' : 'done',
    }));
  const next = samples[(at.sample + 1) % samples.length];
  const lit = toolOf(step.tool);

  return (
    <div className="grid w-full grid-cols-1 gap-5">
      <style href="site-window" precedence="default">
        {CSS}
      </style>
      {/* The app's own look, whatever the page's theme. */}
      <div
        aria-hidden
        className="site-window-settle dark overflow-hidden rounded-[22px] border border-border bg-deep text-foreground shadow-[0_40px_120px_-30px_rgb(8_8_11/55%),0_0_0_1px_rgb(255_255_255/4%)_inset] font-studio"
      >
        <div className="flex h-11 items-center gap-4 border-b border-border px-4 text-[13px]">
          <span className="flex gap-2">
            <span className="size-3 rounded-full bg-foreground/16" />
            <span className="size-3 rounded-full bg-foreground/16" />
            <span className="size-3 rounded-full bg-foreground/16" />
          </span>
          <span className="flex items-center gap-2 whitespace-nowrap">
            <AiMark dot={4} />
            Toollyst Photo
          </span>
          <span className="flex-1 text-center whitespace-nowrap text-muted-foreground max-sm:hidden">
            {t(sample.title)}
          </span>
          <span className="ml-auto rounded-md border border-border px-2.5 py-1 whitespace-nowrap">
            {t('Export')}
          </span>
        </div>

        {/* The picture keeps its size (`--stage` less what was under it);
            the window grows so the words have 13rem of their own under it,
            clear of the picture and of the dock. */}
        <div
          ref={body}
          className="relative h-[calc(var(--stage)_+_18rem_-_var(--under))] [--stage:clamp(30rem,58vw,44rem)] [--under:clamp(11rem,calc(var(--stage)*0.34),15rem)] max-sm:h-[38rem] bg-[radial-gradient(var(--dot)_1px,transparent_1.2px)] bg-size-[22px_22px]"
        >
          {/* The layers so far, the newest on top. */}
          <div className="absolute top-4 left-4 z-10 grid w-max min-w-52 grid-cols-1 gap-0.5 rounded-2xl border border-border bg-glass p-1.5 text-[13px] backdrop-blur-xl max-lg:hidden">
            {layers.map((layer, index) => {
              const Icon = LAYER_ICONS[layer.kind];
              return (
                <div
                  key={`${sample.id}:${layer.step}`}
                  className={cn(
                    'flex h-9 items-center gap-2.5 rounded-lg px-2.5 whitespace-nowrap animate-in fade-in-0 slide-in-from-top-2 duration-500 motion-reduce:animate-none',
                    index === 0 && !working
                      ? 'bg-accent text-foreground'
                      : 'text-muted-foreground',
                  )}
                >
                  <Icon className="size-3.5 shrink-0" />
                  {t(layer.name)}
                </div>
              );
            })}
            <div className="flex h-9 items-center gap-2.5 rounded-lg px-2.5 whitespace-nowrap text-muted-foreground">
              <ImageIcon className="size-3.5 shrink-0" />
              {t('Background')}
            </div>
          </div>

          {/* What was asked, in sight the whole time it works: across the
              top, or beside the picture where there is room. */}
          <RequestCard
            key={sample.id}
            sample={sample}
            className="absolute inset-x-4 top-4 z-10 rounded-2xl border border-border bg-glass px-3.5 py-3 text-[14px] leading-snug backdrop-blur-xl animate-in fade-in-0 duration-500 motion-reduce:animate-none lg:left-auto lg:w-64"
          />

          {/* Every picture of this sample, one shown; the next sample's
              first is loaded already, so nothing blanks between them. */}
          <div className="absolute inset-x-4 top-6 bottom-72 max-lg:top-32 max-sm:top-36 lg:inset-x-72">
            {sample.steps.map((shown, index) => (
              <Image
                key={`${sample.id}:${shown.name}`}
                src={stepImage(sample, index)}
                alt=""
                fill
                unoptimized
                className={cn(
                  'object-contain drop-shadow-[0_18px_40px_rgb(0_0_0/45%)] transition-opacity duration-500 motion-reduce:transition-none',
                  index === pictured ? 'opacity-100' : 'opacity-0',
                )}
              />
            ))}
            {next !== sample ? (
              <Image
                key={`${next.id}:${next.steps[0].name}`}
                src={stepImage(next, 0)}
                alt=""
                fill
                unoptimized
                className="object-contain opacity-0"
              />
            ) : null}
          </div>

          <DotWater
            within={body}
            gridLeft={0}
            gridTop={0}
            className="absolute inset-x-0 bottom-0 h-[58%] w-full"
          />
          <SceneWords
            say={t(step.say)}
            steps={recent}
            className="absolute inset-x-4 bottom-20 h-52 max-sm:text-[12px]"
          />

          <div className="absolute inset-x-0 bottom-4 flex justify-center px-4">
            <div className="flex h-12 items-center gap-1 rounded-2xl border border-border bg-glass px-1.5 backdrop-blur-xl">
              {DOCK.map((group, index) => (
                <div
                  key={group[0].id}
                  className={cn(
                    'flex items-center gap-0.5',
                    index > 0 && 'border-l border-border pl-1',
                  )}
                >
                  {group.map(({ id, icon: Icon }) => (
                    <span
                      key={id}
                      className={cn(
                        'grid size-9 place-items-center rounded-xl transition-colors duration-300',
                        id === lit
                          ? 'bg-accent text-foreground'
                          : 'text-muted-foreground',
                        (id === 'hand' || id === 'redo') && 'max-sm:hidden',
                      )}
                    >
                      <Icon className="size-4" />
                    </span>
                  ))}
                </div>
              ))}
              <span className="grid size-9 place-items-center border-l border-border pl-1">
                <DotOrb
                  variant="small"
                  state={working ? 'working' : 'on'}
                  size={26}
                />
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        {/* Wrapped on wide pages; on a phone one row, out to the window's
            edges, that scrolls sideways. */}
        <fieldset
          ref={tabs}
          aria-label={t('Samples')}
          className="m-0 -mx-1 flex min-w-0 flex-[1_1_28rem] flex-wrap gap-1 border-0 p-0 max-sm:-mx-4 max-sm:flex-nowrap max-sm:overflow-x-auto max-sm:px-3 max-sm:[scrollbar-width:none] max-sm:[&::-webkit-scrollbar]:hidden"
        >
          {samples.map((item, index) => {
            const current = index === at.sample;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={current}
                onClick={() => choose(index)}
                className={cn(
                  'grid shrink-0 gap-1.5 rounded-lg px-2.5 pt-2 pb-1.5 text-left text-sm whitespace-nowrap outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/40',
                  current
                    ? 'text-foreground'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {t(item.title)}
                <span className="block h-0.5 overflow-hidden rounded-full bg-foreground/10">
                  <span
                    className="block h-full rounded-full bg-brand transition-[width] duration-700 motion-reduce:transition-none"
                    style={{
                      width: current
                        ? `${((pictured + 1) / item.steps.length) * 100}%`
                        : '0%',
                    }}
                  />
                </span>
              </button>
            );
          })}
        </fieldset>
        <Link
          href={path(samplePath(sample))}
          className="flex h-10 items-center gap-2 rounded-full px-1 text-sm whitespace-nowrap text-muted-foreground underline-offset-4 outline-none transition-colors hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring/40"
        >
          {t('Watch every step')}
          <ArrowRightIcon aria-hidden className="size-3.5" />
        </Link>
      </div>
    </div>
  );
}
