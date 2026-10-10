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
import { Button } from '@photo/ui/components/button';
import { Slider } from '@photo/ui/components/slider';
import {
  CropIcon,
  EraserIcon,
  ScissorsIcon,
  SlidersHorizontalIcon,
} from 'lucide-react';

import { defineLayerBar } from '../../../shared/lib/layer-bars';
import {
  ensurePhotoStep,
  isPhotoTool,
  openPhotoPanel,
  openPop,
  PHOTO_TOOLS,
} from '../../../shared/lib/photo-tools';
import {
  type DockPop,
  type PhotoPanel,
  useBeginner,
} from '../../../shared/model/beginner';
import { BarChip, GLASS, GlassBar } from '../../../shared/ui/glass';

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

/** What opens over the dock, from its icon there. */
const POPS: { id: DockPop; name: string; icon: typeof CropIcon }[] = [
  { id: 'adjust', name: msg('Adjust'), icon: SlidersHorizontalIcon },
  { id: 'crop', name: msg('Crop'), icon: CropIcon },
];

/** What opens its panel under the chips. */
const CHIPS: {
  id: Exclude<PhotoPanel, 'crop'>;
  name: string;
  icon: typeof CropIcon;
}[] = [
  { id: 'cutout', name: msg('Cut out'), icon: ScissorsIcon },
  { id: 'erase', name: msg('Erase'), icon: EraserIcon },
];

const PANELS: Record<Exclude<PhotoPanel, 'crop'>, typeof CutoutPanel> = {
  cutout: CutoutPanel,
  erase: ErasePanel,
};

/**
 * The photo's own bar: its look, light and color, and crop open the dock's
 * popovers; cutting out the person and erasing open their panel under the
 * chips.
 */
export function PhotoBar({ photo }: { photo: Photo }) {
  const t = useT();
  const panel = useBeginner((s) => s.panel);
  const Panel = panel && panel !== 'crop' ? PANELS[panel] : null;
  const open = (id: Exclude<PhotoPanel, 'crop'>) => {
    if (panel === id) useBeginner.getState().setPanel(null);
    else openPhotoPanel(photo.id, id);
  };

  return (
    <div className="flex flex-col items-center gap-2">
      <GlassBar label={t('Photo')}>
        <BarChip onClick={() => openPop(photo.id, 'looks')}>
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
        {POPS.map(({ id, name, icon: Icon }) => (
          <BarChip key={id} onClick={() => openPop(photo.id, id)}>
            <Icon />
            {t(name)}
          </BarChip>
        ))}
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
