'use client';

import { MATCH_TOOL, type Step, setMatchReference } from '@photo/doc';
import {
  openBeside,
  type Photo,
  photoThumbUrl,
  pickPhotoFiles,
  RectHandles,
  SettingRows,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { Image } from '@photo/editor/host';
import type { Rect } from '@photo/engine';
import { Button } from '@photo/ui/components/button';
import { ImagePlusIcon, ScanIcon } from 'lucide-react';

import type { OwnPart } from '../../../shared/lib/own-parts';
import { finishedStep } from '../../../shared/lib/small-picture';
import { useSmallPicture } from '../../../shared/lib/use-small-picture';
import {
  type LayerValues,
  selectedLayer,
} from '../../../shared/model/layer-values';
import { LayerRow } from '../../../shared/ui/layer-row';
import { LutTile } from '../../../shared/ui/lut-tile';

const VALUES = ['color', 'light', 'keepWhites', 'neutralize'] as const;

const takeFrom = (photoId: string, stepId: string, reference: string) =>
  usePhotoStore
    .getState()
    .edit(photoId, (photo) => setMatchReference(photo, stepId, reference));

/** Opens photos beside this one, which stays in front, and takes the first's colors. */
async function openReference(photoId: string, stepId: string) {
  const files = await pickPhotoFiles();
  if (!files.length) return;
  const [first] = await openBeside(files);
  if (first) takeFrom(photoId, stepId, first);
}

/** An open photo to take the colors from, its name under it; pressed when it is the one. */
function Choice({
  id,
  chosen,
  onPick,
}: {
  id: string;
  chosen: boolean;
  onPick: () => void;
}) {
  const name = usePhotoStore((s) => s.photos[id]?.name ?? '');
  const picture = usePhotoStore((s) => {
    const photo = s.photos[id];
    return photo && photoThumbUrl(photo, s.results[id]);
  });
  return (
    <li className="min-w-0">
      <button
        type="button"
        data-reference={id}
        aria-pressed={chosen}
        onClick={onPick}
        className="group grid w-full cursor-pointer grid-cols-1 gap-1 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="relative block aspect-4/3 overflow-hidden rounded-lg border-2 border-transparent bg-checkerboard bg-clip-padding group-hover:opacity-85 group-aria-pressed:border-brand">
          {picture ? (
            <Image
              src={picture}
              alt=""
              fill
              unoptimized
              className="object-cover"
            />
          ) : null}
        </span>
        <span className="px-0.5 text-center text-xs leading-4 [overflow-wrap:anywhere] group-aria-pressed:text-brand">
          {name}
        </span>
      </button>
    </li>
  );
}

const isWhole = ({ x, y, width, height }: Rect) =>
  x === 0 && y === 0 && width === 1 && height === 1;

/** What a frame measures, and the whole photo again in its place. */
function FrameLine({
  of,
  field,
  what,
  children,
}: {
  of: LayerValues;
  field: string;
  /** Whose frame it is, for the button alone. */
  what: string;
  children: string;
}) {
  const t = useT();
  const whole = isWhole(of.values[field] as Rect);
  return (
    <div className="flex min-w-0 items-center gap-2">
      <p className="m-0 min-w-0 flex-1 text-xs text-muted-foreground [overflow-wrap:anywhere]">
        {children}
      </p>
      <Button
        variant="outline"
        size="sm"
        // Not `disabled`: it keeps the focus after it is used.
        aria-disabled={whole}
        aria-label={what}
        onClick={() => !whole && of.reset([field])}
        className="shrink-0 aria-disabled:opacity-50 pointer-coarse:h-11"
      >
        <ScanIcon />
        {t('Whole')}
      </Button>
    </div>
  );
}

/** Device pixels its longer side is read at. */
const LONG = 640;
/** How tall it is in the column at the most, in px. */
const TALL = 260;

/** The reference as large as the column, and on it the frame its colors are taken from. */
function Reference({ id, of }: { id: string; of: LayerValues }) {
  const t = useT();
  const photo = usePhotoStore((s) => s.photos[id]);
  const results = usePhotoStore((s) => s.results[id]);
  const step = photo ? finishedStep(photo, results) : null;
  const size = (step && results?.steps[step]) || photo?.source;
  const { width = 1, height = 1 } = size ?? {};
  const scale = LONG / Math.max(width, height);
  const picture = useSmallPicture(id, step, {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  });
  if (!photo) return null;
  const area = of.values.referenceArea as Rect;
  return (
    <div
      data-reference-frame
      className="relative justify-self-center"
      style={{
        aspectRatio: `${width} / ${height}`,
        width: `min(100%, ${(TALL * width) / height}px)`,
      }}
    >
      {/* What is outside the frame is dark within the picture alone. */}
      <div className="absolute inset-0 overflow-hidden rounded-lg">
        <LutTile picture={picture} table={null} />
        <span
          className="pointer-events-none absolute shadow-[0_0_0_9999px_rgb(0_0_0/0.5)]"
          style={{
            left: `${area.x * 100}%`,
            top: `${area.y * 100}%`,
            width: `${area.width * 100}%`,
            height: `${area.height * 100}%`,
          }}
        />
      </div>
      <RectHandles
        variant="mask"
        rect={area}
        image={{ width, height }}
        aspect={0}
        label={t('Reference area')}
        onChange={(referenceArea) => of.set({ referenceArea })}
        live
      />
    </div>
  );
}

/**
 * Match color: whose colors, by the open photos' pictures; from which part
 * of it, measured where on this one; and how much of them.
 */
function MatchPart({ photo, step }: { photo: Photo; step: Step }) {
  const t = useT();
  const of = selectedLayer(photo, step);
  const reference = (of.values.photos as string[])[0];
  const here = usePhotoStore((s) => !!reference && reference in s.photos);
  const tabs = usePhotoStore((s) => s.tabs);
  const others = tabs.filter((id) => id !== photo.id);
  // The one it takes them from shows though its place in the strip is closed.
  const choices =
    here && !others.includes(reference) ? [reference, ...others] : others;
  return (
    <div data-match className="grid grid-cols-1 gap-3">
      <section aria-label={t('Reference')} className="grid grid-cols-1 gap-2">
        <h3 className="m-0 text-xs font-medium whitespace-nowrap">
          {t('Take the colors of')}
        </h3>
        {reference && !here ? (
          <p
            role="status"
            className="m-0 rounded-lg bg-muted p-2 text-xs [overflow-wrap:anywhere]"
          >
            {t(
              'The reference photo can’t be found. Pick it again, or another.',
            )}
          </p>
        ) : null}
        {choices.length ? (
          <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(5rem,1fr))] gap-2 p-0">
            {choices.map((id) => (
              <Choice
                key={id}
                id={id}
                chosen={id === reference}
                onPick={() =>
                  id === reference
                    ? of.set({ photos: [] })
                    : takeFrom(photo.id, step.id, id)
                }
              />
            ))}
          </ul>
        ) : null}
        <Button
          variant="outline"
          size="sm"
          onClick={() => void openReference(photo.id, step.id)}
          className="w-full pointer-coarse:h-11"
        >
          <ImagePlusIcon />
          {t('Open a photo')}
        </Button>
        {reference && here ? (
          <>
            <Reference id={reference} of={of} />
            <FrameLine
              of={of}
              field="referenceArea"
              what={t('Take them from the whole reference')}
            >
              {t('It takes the colors inside the frame on the reference.')}
            </FrameLine>
          </>
        ) : null}
      </section>
      <FrameLine
        of={of}
        field="area"
        what={t('Measure the whole of this photo')}
      >
        {t('The frame on this photo is where its own colors are measured.')}
      </FrameLine>
      <SettingRows inset>
        {VALUES.map((field) => (
          <LayerRow key={field} of={of} toolId={MATCH_TOOL} field={field} />
        ))}
      </SettingRows>
    </div>
  );
}

export const matchPart: OwnPart = {
  id: 'match',
  when: ({ toolId }) => toolId === MATCH_TOOL,
  Part: MatchPart,
  omit: ['photos', 'referenceArea', 'area', ...VALUES],
};
