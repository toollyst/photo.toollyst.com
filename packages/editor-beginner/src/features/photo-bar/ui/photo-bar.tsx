'use client';

import {
  BRUSH_SIZE,
  cn,
  msg,
  type Photo,
  removeArea,
  useBrush,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { Image } from '@photo/editor/host';
import { FULL_RECT, valuesOf } from '@photo/engine';
import type { Step } from '@photo/engine-director';
import { getTool } from '@photo/engine-tools';
import { Button } from '@photo/ui/components/button';
import { Slider } from '@photo/ui/components/slider';
import {
  CropIcon,
  EraserIcon,
  ScissorsIcon,
  SlidersHorizontalIcon,
  Wand2Icon,
} from 'lucide-react';

import { defineLayerBar } from '../../../shared/lib/layer-bars';
import {
  endCrop,
  ensurePhotoStep,
  isPhotoTool,
  openPhotoPanel,
  PHOTO_TOOLS,
  startCrop,
} from '../../../shared/lib/photo-tools';
import { type PhotoPanel, useBeginner } from '../../../shared/model/beginner';
import { BarChip, GLASS, GlassBar } from '../../../shared/ui/glass';

/** The photo's tool values, its defaults where it has none. */
function toolValues(step: Step | undefined) {
  const tool = step ? getTool(step.toolId) : undefined;
  return tool && step ? valuesOf(tool, step) : {};
}

const signed = (value: number) =>
  value > 0 ? `+${value}` : value < 0 ? `−${-value}` : '0';

/** A slider whose track shows what it does, from one end to the other. */
function TintedSlider({
  id,
  label,
  value,
  track,
  onChange,
}: {
  id: string;
  label: string;
  value: number;
  /** The track's colors, as utility classes of a left-to-right gradient. */
  track: string;
  onChange: (value: number) => void;
}) {
  return (
    <div className="grid grid-cols-1 gap-2">
      <div className="flex items-center justify-between text-[13px]">
        <label htmlFor={id} className="whitespace-nowrap">
          {label}
        </label>
        <span className="min-w-[4ch] text-right font-mono text-xs text-muted-foreground">
          {signed(value)}
        </span>
      </div>
      <Slider
        id={id}
        aria-label={label}
        min={-100}
        max={100}
        value={[value]}
        onValueChange={(next) =>
          onChange(Array.isArray(next) ? next[0] : Number(next))
        }
        className={cn(
          '**:data-[slot=slider-range]:bg-transparent **:data-[slot=slider-track]:bg-linear-to-r',
          track,
        )}
      />
    </div>
  );
}

function AdjustPanel({ photo }: { photo: Photo }) {
  const t = useT();
  const adjust = photo.steps.find((step) => step.toolId === PHOTO_TOOLS.adjust);
  const auto = photo.steps.find((step) => step.toolId === PHOTO_TOOLS.auto);
  const values = toolValues(adjust);
  const set = (field: 'brightness' | 'temperature', value: number) => {
    if (adjust) {
      usePhotoStore
        .getState()
        .editStepProp(photo.id, adjust.id, `light.${field}`, value);
    } else {
      ensurePhotoStep(photo.id, PHOTO_TOOLS.adjust, { [field]: value });
    }
  };
  return (
    <div className="grid grid-cols-1 gap-4">
      <TintedSlider
        id={`${photo.id}-brightness`}
        label={t('Brightness')}
        value={Number(values.brightness ?? 0)}
        track="**:data-[slot=slider-track]:from-background **:data-[slot=slider-track]:to-foreground"
        onChange={(value) => set('brightness', value)}
      />
      <TintedSlider
        id={`${photo.id}-warmth`}
        label={t('Warmth')}
        value={Number(values.temperature ?? 0)}
        track="**:data-[slot=slider-track]:from-mark-2 **:data-[slot=slider-track]:to-warning"
        onChange={(value) => set('temperature', value)}
      />
      <Button
        variant="secondary"
        size="sm"
        aria-pressed={!!auto}
        className="justify-self-start aria-pressed:bg-brand/20"
        onClick={() => {
          const store = usePhotoStore.getState();
          if (auto) {
            const index = photo.steps.indexOf(auto);
            store.removeStep(photo.id, index);
          } else {
            ensurePhotoStep(photo.id, PHOTO_TOOLS.auto);
          }
        }}
      >
        <Wand2Icon />
        {t('Auto')}
      </Button>
    </div>
  );
}

/** The crop's ratios, each drawn as its own shape. */
const RATIOS = [
  { id: 'free', name: msg('Original') },
  { id: '1:1', name: msg('Square') },
  { id: '4:5', name: '4:5' },
  { id: '9:16', name: msg('Story') },
  { id: '16:9', name: msg('Wide') },
] as const;

/** `4:5` as a number: width over height. */
const ratioOf = (ratio: string) => {
  const [width, height] = ratio.split(':').map(Number);
  return width / height;
};

/** A ratio's tile shape, as large as fits 32 × 28 px. */
const fitIn = (ratio: number) =>
  ratio >= 32 / 28
    ? { width: 32, height: 32 / ratio }
    : { width: 28 * ratio, height: 28 };

function CropPanel({ photo }: { photo: Photo }) {
  const t = useT();
  const crop = photo.steps.find((step) => step.toolId === PHOTO_TOOLS.crop);
  const aspect = String(toolValues(crop).aspect ?? 'free');
  return (
    <div className="grid grid-cols-1 gap-3">
      <div className="grid grid-cols-5 gap-1.5">
        {RATIOS.map(({ id, name }) => (
          <button
            key={id}
            type="button"
            aria-pressed={aspect === id}
            onClick={() => {
              if (!crop) return;
              usePhotoStore.getState().editStepProps(
                photo.id,
                crop.id,
                id === 'free'
                  ? [
                      ['crop.aspect', 'free'],
                      ['crop.area', FULL_RECT],
                    ]
                  : [['crop.aspect', id]],
              );
            }}
            className="flex h-16 flex-col items-center justify-center gap-1.5 rounded-[10px] text-[11px] text-muted-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-accent aria-pressed:text-foreground"
          >
            <span
              className="grid h-7 w-8 place-items-center"
              aria-hidden="true"
            >
              <span
                className="rounded-[3px] border-[1.5px] border-current"
                style={fitIn(
                  id === 'free'
                    ? photo.source.width / photo.source.height
                    : ratioOf(id),
                )}
              />
            </span>
            <span className="whitespace-nowrap">{t(name)}</span>
          </button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        {t('Drag the frame on the photo.')}
      </p>
      <Button
        size="sm"
        className="justify-self-end"
        onClick={() => endCrop(photo.id)}
      >
        {t('Done')}
      </Button>
    </div>
  );
}

function CutoutPanel({ photo }: { photo: Photo }) {
  const t = useT();
  const cut = photo.steps.find((step) => step.toolId === PHOTO_TOOLS.cutout);
  return (
    <div className="grid grid-cols-1 gap-3">
      <p className="text-[13px] text-muted-foreground">
        {cut
          ? t('The background is cleared.')
          : t('Keeps the person and clears the background.')}
      </p>
      <Button
        size="sm"
        variant={cut ? 'secondary' : 'default'}
        className="justify-self-start"
        onClick={() => {
          if (cut) {
            usePhotoStore
              .getState()
              .removeStep(photo.id, photo.steps.indexOf(cut));
          } else {
            ensurePhotoStep(photo.id, PHOTO_TOOLS.cutout);
          }
        }}
      >
        <ScissorsIcon />
        {cut ? t('Bring the background back') : t('Cut out the person')}
      </Button>
    </div>
  );
}

function ErasePanel({ photo }: { photo: Photo }) {
  const t = useT();
  const strokes = useBeginner((s) => s.erase);
  const size = useBrush((s) => s.size);
  return (
    <div className="grid grid-cols-1 gap-3">
      <p className="text-[13px] text-muted-foreground">
        {t('Paint over what should go. The gap fills in from around it.')}
      </p>
      <div className="grid grid-cols-1 gap-2">
        <label
          htmlFor={`${photo.id}-brush`}
          className="text-[13px] whitespace-nowrap"
        >
          {t('Brush size')}
        </label>
        <Slider
          id={`${photo.id}-brush`}
          aria-label={t('Brush size')}
          min={BRUSH_SIZE.min}
          max={BRUSH_SIZE.max}
          value={[size]}
          onValueChange={(next) =>
            useBrush
              .getState()
              .setSize(Array.isArray(next) ? next[0] : Number(next))
          }
        />
      </div>
      <div className="flex justify-end gap-2">
        <Button
          size="sm"
          variant="ghost"
          disabled={!strokes.length}
          onClick={() => useBeginner.getState().setErase([])}
        >
          {t('Start over')}
        </Button>
        <Button
          size="sm"
          disabled={!strokes.length}
          onClick={() => {
            const now = usePhotoStore.getState().photos[photo.id];
            if (now) {
              removeArea(now, {
                kind: 'brush',
                strokes,
                feather: 0,
                invert: false,
              });
            }
            openPhotoPanel(photo.id, null);
          }}
        >
          {t('Done')}
        </Button>
      </div>
    </div>
  );
}

const CHIPS: {
  id: PhotoPanel;
  name: string;
  icon: typeof CropIcon;
}[] = [
  { id: 'adjust', name: msg('Adjust'), icon: SlidersHorizontalIcon },
  { id: 'crop', name: msg('Crop'), icon: CropIcon },
  { id: 'cutout', name: msg('Cut out'), icon: ScissorsIcon },
  { id: 'erase', name: msg('Erase'), icon: EraserIcon },
];

const PANELS: Record<PhotoPanel, typeof AdjustPanel> = {
  adjust: AdjustPanel,
  crop: CropPanel,
  cutout: CutoutPanel,
  erase: ErasePanel,
};

/**
 * The photo's own bar: its look, light and warmth, crop, cutting out the
 * person and erasing, each opening its panel under the chips.
 */
export function PhotoBar({ photo }: { photo: Photo }) {
  const t = useT();
  const panel = useBeginner((s) => s.panel);
  const Panel = panel ? PANELS[panel] : null;
  const open = (id: PhotoPanel) => {
    if (panel === id) {
      if (id === 'crop') endCrop(photo.id);
      else useBeginner.getState().setPanel(null);
      return;
    }
    if (id === 'crop') startCrop(photo.id);
    else openPhotoPanel(photo.id, id);
  };

  return (
    <div className="flex flex-col items-center gap-2">
      <GlassBar label={t('Photo')}>
        <BarChip onClick={() => useBeginner.getState().setSheet('looks')}>
          <span className="relative size-[18px] overflow-hidden rounded-[5px]">
            <Image
              src={photo.source.thumbUrl}
              alt=""
              fill
              unoptimized
              className="object-cover"
            />
          </span>
          {t('Looks')}
        </BarChip>
        {CHIPS.map(({ id, name, icon: Icon }) => (
          <BarChip key={id} pressed={panel === id} onClick={() => open(id)}>
            <Icon />
            {t(name)}
          </BarChip>
        ))}
      </GlassBar>
      {Panel ? (
        <section
          aria-label={t(CHIPS.find((chip) => chip.id === panel)?.name ?? '')}
          className={cn(GLASS, 'w-80 rounded-[14px] p-4 text-foreground')}
        >
          <Panel photo={photo} />
        </section>
      ) : null}
    </div>
  );
}

/** The bar of the photo itself, and of the tools that belong to it. */
export const photoBar = defineLayerBar({
  id: 'photo',
  when: (step) => step === null || isPhotoTool(step),
  Bar: ({ photo }) => <PhotoBar photo={photo} />,
});
