'use client';

import { hairNow } from '@photo/doc';
import {
  type AreaOutput,
  clearRefined,
  cn,
  dropEdgeHair,
  findEdgeHair,
  heldTool,
  isAutoAlready,
  maskGoesOn,
  msg,
  type Photo,
  putDown,
  refineByItself,
  refineEdge,
  sendSelection,
  useAimedAt,
  useEdgeHand,
  useFinding,
  useKeepEdge,
  useKeyLabels,
  useMaskHeld,
  usePhotoStore,
  useSelectionBox,
  useT,
} from '@photo/editor';
import type { EdgeBrush } from '@photo/engine';
import { Button } from '@photo/ui/components/button';
import { HelpTip } from '@photo/ui-fields';
import {
  ContrastIcon,
  EraserIcon,
  EyeIcon,
  MinusIcon,
  PlusIcon,
  SlidersHorizontalIcon,
  SparklesIcon,
  SquareDashedIcon,
  SquareIcon,
  SunIcon,
} from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { useFrame } from '../../../shared/lib/use/use-frame';
import { openOptions } from '../../../shared/model/column';
import { COVER_FILL, useCover } from '../../../shared/model/stage/mask-cover';
import {
  EDGE_LOOKS,
  type EdgeLookAs,
  nextEdgeLook,
  REFINE_TOOL,
  setEdgeLook,
  showBefore,
  useEdgeLook,
} from '../../../shared/model/tools/edge-look';
import {
  brushFromSlider,
  brushToSlider,
  PX_BRUSH,
  setPxBrush,
  usePxBrush,
} from '../../../shared/model/tools/px-brush';
import { pressName } from '../../../shared/model/value-press';
import { BarChip, BarTile } from '../../../shared/ui/glass';
import { ValueLine } from '../../../shared/ui/px-slider';
import { ThingCard } from '../../../shared/ui/thing-card';
import { edgeOf, holdEdge } from '../model/edge-values';
import { cleansFringe } from '../model/mask-tool';
import { REFINE_KEYS, strokeDoes, useRefineBrush } from '../model/refine';
import { EdgeLength } from './edge-line';
import { SelectFirst } from './select-first';

const LOOKS: Record<EdgeLookAs, { name: string; icon: typeof SunIcon }> = {
  line: { name: msg('Its line'), icon: SquareDashedIcon },
  cover: { name: msg('The rest covered'), icon: ContrastIcon },
  mask: { name: msg('The mask'), icon: SquareIcon },
  white: { name: msg('On white'), icon: SunIcon },
  black: { name: msg('On black'), icon: SquareIcon },
};

/** How a view looks, small: what is in it, on what the rest is (covered, in the person's own color). */
const FACE: Record<Exclude<EdgeLookAs, 'cover'>, string> = {
  line: 'border border-dashed border-current',
  mask: 'bg-linear-to-r from-black from-50% to-white to-50% ring-1 ring-border',
  white: 'bg-white ring-1 ring-border',
  black: 'bg-black ring-1 ring-border',
};

const Face = ({ as }: { as: EdgeLookAs }) => {
  const color = useCover((s) => s.color);
  return (
    <span
      aria-hidden="true"
      className={cn(
        'block size-4 rounded-xs',
        as === 'cover' ? [COVER_FILL[color], 'ring-1 ring-border'] : FACE[as],
      )}
    />
  );
};

const TILE = 'shrink-0 pointer-coarse:size-11';

/** How what is selected shows, and the edge before refining while held. */
export function LookButtons({ className }: { className?: string }) {
  const t = useT();
  const keyOf = useKeyLabels();
  const { as, before } = useEdgeLook();
  const hold = {
    onPointerDown: () => showBefore(true),
    onPointerUp: () => showBefore(false),
    onPointerCancel: () => showBefore(false),
    onPointerLeave: () => showBefore(false),
    onBlur: () => showBefore(false),
    onKeyDown: (event: React.KeyboardEvent) => {
      if (event.key === ' ' || event.key === 'Enter') showBefore(true);
    },
    onKeyUp: () => showBefore(false),
  };
  return (
    // Under a finger the last one goes under the rest where they fill the row.
    <div className={cn('flex gap-1 pointer-coarse:flex-wrap', className)}>
      <div
        role="toolbar"
        aria-label={t('View of the edge')}
        className="flex flex-1 gap-1"
      >
        {EDGE_LOOKS.map((each) => (
          <BarTile
            key={each}
            data-look={each}
            label={t(LOOKS[each].name)}
            shortcut={keyOf(REFINE_KEYS.look.id)}
            pressed={as === each}
            onClick={() => setEdgeLook(each)}
            icon={<Face as={each} />}
            className={TILE}
          />
        ))}
      </div>
      <BarTile
        label={t('Before refining, while held')}
        shortcut={keyOf(REFINE_KEYS.before.id)}
        pressed={before}
        data-before=""
        icon={<EyeIcon className="size-4" />}
        className={cn(TILE, 'touch-none select-none')}
        {...hold}
      />
    </div>
  );
}

const BRUSHES: {
  brush: EdgeBrush;
  name: string;
  /** What it is on the edge of a mask, where that is another. */
  onMask?: string;
  icon: typeof PlusIcon;
}[] = [
  { brush: 'find', name: msg('Find the edge again'), icon: SparklesIcon },
  {
    brush: 'add',
    name: msg('Add to the selection'),
    onMask: msg('Add to the mask'),
    icon: PlusIcon,
  },
  {
    brush: 'take',
    name: msg('Take from the selection'),
    onMask: msg('Take from the mask'),
    icon: MinusIcon,
  },
  { brush: 'back', name: msg('Put the first edge back'), icon: EraserIcon },
];

/** What a stroke does; with ⌥ held, the other way round. */
export function BrushButtons({
  photoId,
  className,
}: {
  photoId: string;
  className?: string;
}) {
  const t = useT();
  const { brush, turned } = useRefineBrush();
  const selected = !!useAimedAt(photoId)?.area;
  const masked = !!useMaskHeld(photoId)?.refining;
  const does = strokeDoes(brush, turned);
  return (
    <div
      role="toolbar"
      aria-label={t('What the brush does')}
      className={cn('flex', className)}
    >
      {BRUSHES.map(({ brush: each, name, onMask, icon: Icon }) => (
        <BarTile
          key={each}
          data-brush={each}
          label={t((masked && onMask) || name)}
          disabled={!selected}
          pressed={does === each}
          onClick={() => useRefineBrush.setState({ brush: each })}
          icon={<Icon className="size-4" />}
          className={TILE}
        />
      ))}
    </div>
  );
}

/** The brush's size in the photo's pixels, finer the smaller it is. */
export function RefineBrushSize({
  photo,
  className,
}: {
  photo: Photo;
  className?: string;
}) {
  const t = useT();
  const id = useId();
  const { width, height } = useFrame(photo.id);
  const size = usePxBrush(REFINE_TOOL, Math.min(width, height));
  return (
    <div data-edge="brush" className={className}>
      <ValueLine
        id={id}
        name={t('Brush size')}
        value={size}
        unit="px"
        least={PX_BRUSH.min}
        most={PX_BRUSH.max}
        toSlider={brushToSlider}
        fromSlider={brushFromSlider}
        disabled={!photo.area}
        onChange={(next) => setPxBrush(REFINE_TOOL, next)}
      />
    </div>
  );
}

/** One of the edge's values from 0 to 100. */
function EdgeShare({
  photo,
  of,
  name,
}: {
  photo: Photo;
  of: 'contrast' | 'decontaminate';
  name: string;
}) {
  const id = useId();
  return (
    <div data-edge={of}>
      <ValueLine
        id={id}
        name={name}
        value={Math.round(edgeOf(photo)?.[of] ?? 0)}
        unit="%"
        least={0}
        most={100}
        toSlider={(value) => value / 100}
        fromSlider={(at) => Math.round(at * 100)}
        disabled={!photo.area}
        onPress={holdEdge(photo.id)}
        onChange={(value) => refineEdge(photo.id, { [of]: value }, pressName())}
      />
    </div>
  );
}

/** How many strokes are found again by now, while the whole of it is worked out. */
function Finding({ photoId }: { photoId: string }) {
  const t = useT();
  const finding = useEdgeHand((s) => s.finding[photoId]);
  if (!finding) return null;
  const { found, of } = finding;
  return (
    <div role="status" data-finding-strokes="" className="grid gap-1 py-1">
      <p className="m-0 text-xs text-muted-foreground">
        {t('Finding the edge under strokes: {found} of {count}', {
          found,
          count: of,
        })}
      </p>
      <div className="h-1 overflow-hidden rounded-full bg-input">
        <div
          style={{ width: `${(100 * found) / Math.max(1, of)}%` }}
          className="h-full bg-primary"
        />
      </div>
    </div>
  );
}

/** Where the color fringe goes and shows: a selection has no colors of its own. */
function FringeSaid({ masked }: { masked: boolean }) {
  const t = useT();
  const { as } = useEdgeLook();
  if (masked && (as === 'white' || as === 'black')) return null;
  return (
    <p className="m-0 pb-2 text-xs text-muted-foreground [overflow-wrap:anywhere]">
      {masked
        ? null
        : t(
            'A selection has no colors, so this goes in where it is sent.',
          )}{' '}
      {as === 'white' || as === 'black' ? null : (
        <Button
          variant="link"
          onClick={() => setEdgeLook('white')}
          className="h-auto p-0 text-xs font-normal pointer-coarse:min-h-11"
        >
          {t('It shows on white and on black.')}
        </Button>
      )}
    </p>
  );
}

const SENDS: { to: AreaOutput; name: string }[] = [
  { to: 'mask', name: msg('As mask') },
  { to: 'layer', name: msg('As new layer') },
  { to: 'clean', name: msg('Fringe only') },
];

/** Where the refined selection goes, each done by its press; what is made is selected, and the tool put down. */
function SendButtons({ photo }: { photo: Photo }) {
  const t = useT();
  const id = useId();
  const box = useSelectionBox(photo.id);
  const [sending, setSending] = useState<AreaOutput | null>(null);
  // Nothing is left of it, by its values: there is nothing to send.
  const some = !!photo.area && !(box?.current && !box.selected);
  const masks = maskGoesOn(photo) !== null;
  const send = async (to: AreaOutput) => {
    if (sending) return;
    setSending(to);
    const made = await sendSelection(photo.id, to);
    setSending(null);
    if (made && heldTool(photo.id) === REFINE_TOOL) putDown(photo.id);
  };
  return (
    <fieldset
      aria-label={t('Where it goes')}
      aria-describedby={some && !masks ? id : undefined}
      className="m-0 grid min-w-0 grid-cols-1 gap-1.5 border-0 p-0"
    >
      <div className="flex flex-wrap gap-1.5">
        {SENDS.map(({ to, name }) => (
          <Button
            key={to}
            variant="secondary"
            size="sm"
            data-send={to}
            aria-busy={sending === to}
            disabled={!some || (to === 'mask' && !masks)}
            onClick={() => void send(to)}
            className="h-8 flex-auto px-2 text-xs pointer-coarse:h-11"
          >
            {t(name)}
          </Button>
        ))}
      </div>
      {some && !masks ? (
        <p
          id={id}
          className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]"
        >
          {t('Select a layer to make this its mask.')}
        </p>
      ) : null}
    </fieldset>
  );
}

const HAIR = ['hair'] as const;

/** Hair, fur and veils along the edge, found by a model; pressed again, the edge as it was. */
function HairRow({ photoId }: { photoId: string }) {
  const t = useT();
  const area = useAimedAt(photoId)?.area;
  const found = !!area && hairNow(area) !== null;
  const finding = useFinding(
    ({ now }) =>
      now?.photoId === photoId &&
      now.thing === 'hair' &&
      now.stage === 'finding',
  );
  return (
    <div className="grid grid-cols-1 gap-1.5 pt-2">
      <div className="flex items-center gap-2">
        <BarChip
          data-find-hair=""
          pressed={found}
          disabled={!area}
          aria-busy={finding}
          onClick={() =>
            found ? dropEdgeHair(photoId) : void findEdgeHair(photoId)
          }
          className="flex-1 border"
        >
          {t('Find hair and fur')}
        </BarChip>
        <HelpTip label={t('Finding hair')}>
          {t(
            'A model tells the strands of hair, fur and veils along the edge from what is behind them. Where they reach farther, rub with Find the edge again; where it took too much, with Put the first edge back.',
          )}
        </HelpTip>
      </div>
      <ThingCard photoId={photoId} things={HAIR} />
    </div>
  );
}

/** Keeps the edge at hand, with views of all of it, while it is refined. */
function KeepEdge({ photoId }: { photoId: string }) {
  useKeepEdge(photoId, true);
  return null;
}

/** The values past the row or the first of the column: what the picture decides of the edge, then the rest. */
export function RefineOptions({ photoId }: { photoId: string }) {
  const t = useT();
  const photo = useAimedAt(photoId);
  const frame = useFrame(photoId);
  const hold = useMaskHeld(photoId);
  const masked = !!hold?.refining;
  const fringed = usePhotoStore(
    (s) => !masked || cleansFringe(s.photos[photoId], hold.id),
  );
  useEffect(() => () => showBefore(false), []);
  if (!photo) return null;
  const { area } = photo;
  return (
    <div className="grid grid-cols-1">
      {area ? <KeepEdge photoId={photoId} /> : null}
      <LookButtons className="pb-2" />
      <div className="flex items-center gap-2 pointer-coarse:flex-wrap">
        <BrushButtons photoId={photoId} className="flex-1 gap-1" />
        <Button
          variant="outline"
          size="sm"
          disabled={!area || isAutoAlready(photoId)}
          onClick={() => refineByItself(photoId)}
          className="h-8 px-3 text-xs pointer-coarse:h-11"
        >
          {t('Auto')}
        </Button>
        <HelpTip label={t('Refining by itself')}>
          {t(
            'Looks as far round the edge as it can be off, by how it was selected, and clears specks. Rub along the edge for what it missed, and where the inside shows through, rub with Put the first edge back.',
          )}
        </HelpTip>
      </div>
      <HairRow photoId={photoId} />
      {area || masked ? null : (
        <div className="pt-2">
          <SelectFirst photoId={photoId} />
        </div>
      )}
      <RefineBrushSize photo={photo} />
      <EdgeLength photo={photo} of="radius" name={t('Radius')} frame={frame} />
      <EdgeLength photo={photo} of="even" name={t('Even out')} frame={frame} />
      <EdgeShare photo={photo} of="contrast" name={t('Contrast')} />
      <EdgeLength
        photo={photo}
        of="feather"
        name={t('Soften edge')}
        frame={frame}
      />
      <EdgeLength photo={photo} of="move" name={t('Move edge')} frame={frame} />
      <Finding photoId={photoId} />
      <div className="mt-2 grid grid-cols-1 border-t pt-2">
        <EdgeLength
          photo={photo}
          of="specks"
          name={t('Clear specks')}
          frame={frame}
        />
        {fringed ? (
          <>
            <EdgeShare
              photo={photo}
              of="decontaminate"
              name={t('Color fringe')}
            />
            <FringeSaid masked={masked} />
          </>
        ) : null}
        {/* A mask is where it goes already. */}
        {masked ? null : <SendButtons photo={photo} />}
        <Button
          variant="ghost"
          size="sm"
          disabled={!area}
          onClick={() => clearRefined(photoId)}
          className="mt-1 justify-self-start pointer-coarse:h-11"
        >
          {t('Clear refining')}
        </Button>
      </div>
    </div>
  );
}

/** The same in a phone's row: the brush, its size and the views; the values are in the sheet. */
export function RefineRow({ photoId }: { photoId: string }) {
  const t = useT();
  const photo = useAimedAt(photoId);
  const { as } = useEdgeLook();
  const selected = !!photo?.area;
  // Nothing to refine: the sheet says so, with the ways to select.
  useEffect(() => {
    if (!selected) openOptions(photoId);
  }, [selected, photoId]);
  if (!photo) return null;
  return (
    <>
      {photo.area ? <KeepEdge photoId={photoId} /> : null}
      {/* All four are there before the row slides. */}
      <BrushButtons photoId={photoId} className="shrink-0 gap-0.5" />
      <BarTile
        label={t('View: {name}', { name: t(LOOKS[as].name) })}
        onClick={nextEdgeLook}
        icon={<Face as={as} />}
        className={TILE}
      />
      <RefineBrushSize photo={photo} className="w-64 shrink-0" />
    </>
  );
}

/** What stays beside a phone's row as it slides: the way to the sheet. */
export function RefineRowEnd({ photoId }: { photoId: string }) {
  const t = useT();
  return (
    <BarTile
      label={t('Options')}
      onClick={() => openOptions(photoId)}
      icon={<SlidersHorizontalIcon className="size-4" />}
      className={TILE}
    />
  );
}
