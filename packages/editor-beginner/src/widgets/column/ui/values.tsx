'use client';

import { layerMaskId, onlyThings, placedBox, type Step } from '@photo/doc';
import {
  cn,
  type HeldTool,
  MASK_TOOL,
  maskOfLayer,
  msg,
  type Photo,
  selectOne,
  ToolForm,
  toolCommand,
  toolOf,
  useEscape,
  useHeldTool,
  useKeyLabels,
  useMaskHeld,
  usePicked,
  useT,
} from '@photo/editor';
import {
  getLayerSpec,
  layerKindOf,
  layerSchema,
  STYLE_PROPS,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { Button } from '@photo/ui/components/button';
import { Kbd } from '@photo/ui/components/kbd';
import { VenetianMaskIcon } from 'lucide-react';
import type { CSSProperties } from 'react';

import {
  EdgeGroup,
  leaveMaskView,
  maskedStep,
  openMask,
} from '../../../features/area-tools';
import { AreaWork } from '../../../features/area-work';
import { BendButtons } from '../../../features/bend-tools';
import { CombinePart } from '../../../features/combine-part';
import { CutOut } from '../../../features/cut-out';
import { Develop, PhotoHistogram } from '../../../features/develop';
import { FitPart } from '../../../features/fit-background';
import { LaidTogether } from '../../../features/laid-together';
import { EffectsOfMany, EffectsPart } from '../../../features/layer-effects';
import { LOOK_KEYS, LookPart } from '../../../features/look-part';
import { MockupButton } from '../../../features/mockup';
import { OnlyBelow } from '../../../features/only-below';
import { AlignPart, PLACE_KEY, PlacePart } from '../../../features/place-part';
import { WrapPart } from '../../../features/text-layout';
import { omittedOf, ownPartFor } from '../../../shared/lib/own-parts';
import { pressTool } from '../../../shared/lib/photo-layers';
import { toolsIn } from '../../../shared/lib/tool-order';
import { useLayout } from '../../../shared/lib/use/use-layout';
import { useColumn } from '../../../shared/model/column';
import { useTarget } from '../../../shared/model/stage/looking';
import {
  closeView,
  useOpenedView,
} from '../../../shared/model/stage/opened-view';
import {
  SCOPE_TALL,
  useScopeLook,
} from '../../../shared/model/stage/scope-look';
import { TYPE } from '../../../shared/model/tools/typing';
import { pressedValue } from '../../../shared/model/value-press';
import { BarChip, BarTile } from '../../../shared/ui/glass';
import { ThingCard } from '../../../shared/ui/thing-card';
import {
  AllFeatures,
  AutoButton,
  AutoWhiteBalance,
  FeatureList,
  FeatureRows,
  FeatureValues,
} from './features';
import { ManyValues } from './many-values';

/** Round the box of the photo's levels over its values, in rem. */
const ROUND_SCOPE = 0.75;

/**
 * Groups whose tools are taken elsewhere than over their options: those of
 * the photo's values are each beside its own, the area tools say themselves
 * which draw and which find, and the tools that retouch or reshape have
 * their own row.
 */
const ELSEWHERE: readonly HeldTool['group'][] = [
  'color',
  'area',
  'retouch',
  'reshape',
];

/** Whether another of the tool's group is taken over its options, by its name. */
export const hasGroupTools = ({ group }: HeldTool) =>
  !ELSEWHERE.includes(group) && toolsIn(group).length > 1;

/** More of a group's tools than this are not told apart by a row of their names, nor fit a phone's title. */
export const MOST_NAMED = 3;

/** The tools of the one in hand's group, to take another of them, by their names or, when they are many, their pictures; nothing when it is alone. */
export function GroupTools({
  photoId,
  tool,
}: {
  photoId: string;
  tool: HeldTool;
}) {
  const t = useT();
  const keyOf = useKeyLabels();
  if (!hasGroupTools(tool)) return null;
  const all = toolsIn(tool.group);
  if (all.length > MOST_NAMED) {
    return all.map(({ id, name, icon: Icon }) => (
      <BarTile
        key={id}
        data-group-tool={id}
        label={t(name)}
        shortcut={keyOf(toolCommand(id))}
        pressed={id === tool.id}
        onClick={() => id !== tool.id && pressTool(photoId, id)}
        icon={<Icon className="size-4" />}
        className="size-9 shrink-0 pointer-coarse:size-11"
      />
    ));
  }
  return all.map((each) => (
    <BarChip
      key={each.id}
      data-group-tool={each.id}
      pressed={each.id === tool.id}
      onClick={() => each.id !== tool.id && pressTool(photoId, each.id)}
      className="shrink-0"
    >
      {t(each.name)}
    </BarChip>
  ));
}

/**
 * A tool's options, in place of the values; its group's other tools over
 * them. With those that select a part of the photo, what is selected and
 * what can be done with it, so what comes next is at hand: under them,
 * beside them under an upright tablet's photo, and in a phone's sheet
 * either the one or the other, as its row asked for.
 */
function Options({ photo, tool }: { photo: Photo; tool: HeldTool }) {
  const t = useT();
  const layout = useLayout();
  const beside = layout === 'wide';
  const works = useColumn((s) => s.works) && layout === 'phone';
  const Own = tool.Options;
  const selects = tool.group === 'area' && !tool.onArea;
  const hold = useMaskHeld(photo.id);
  const options =
    works && selects ? null : (
      <section
        aria-label={t(tool.name)}
        className="grid grid-cols-1 gap-4 pr-2 sm:pt-1"
      >
        {/* A phone's sheet has them in its title. */}
        {hasGroupTools(tool) && layout !== 'phone' ? (
          <div className="flex flex-wrap gap-1">
            <GroupTools photoId={photo.id} tool={tool} />
          </div>
        ) : null}
        {Own ? <Own photoId={photo.id} /> : null}
      </section>
    );
  if (!selects) {
    // The mask's layer has its values right under it, to be set as it is painted.
    const step = tool.id === MASK_TOOL && hold && maskedStep(photo, hold.id);
    return step ? (
      <>
        {options}
        <div
          data-masked-values
          className="mt-3 border-t pt-2"
          onPointerDownCapture={leaveMaskView}
          onKeyDownCapture={leaveMaskView}
        >
          <StepValues photo={photo} step={step} />
        </div>
      </>
    ) : (
      options
    );
  }
  // What it draws or finds is a part of a mask: the selection is not in it.
  if (hold) return options;
  return (
    <div
      className={layout === 'upright' ? 'grid grid-cols-2 gap-4' : 'contents'}
    >
      {options}
      <section
        aria-label={t('Selection', undefined, 'title')}
        className={layout === 'upright' ? 'min-w-0' : 'contents'}
      >
        <div
          className={cn(
            'pr-2',
            options && layout !== 'upright' && 'mt-3 border-t pt-1',
            // Where its options are longer than the column it stands at
            // the column's foot, and they scroll over it: selecting moves
            // nothing.
            beside &&
              'sticky -bottom-4 z-20 -mr-2 -ml-4 bg-sidebar pr-4 pb-2 pl-4',
          )}
        >
          {options && layout === 'phone' ? null : (
            <AreaWork photo={photo} row={beside} />
          )}
          <EdgeGroup photo={photo} />
        </div>
        {photo.area ? (
          <div className="pr-2">
            <FeatureRows photo={photo} of="area" />
          </div>
        ) : null}
      </section>
    </div>
  );
}

/** Opens the mask of a layer, saying whether it has one: painting it is a tool of its own. */
function MaskLine({ photo, step }: { photo: Photo; step: Step }) {
  const t = useT();
  const shortcut = useKeyLabels()(toolCommand(MASK_TOOL));
  const id = layerMaskId(photo, step.id);
  const mask = id ? maskOfLayer(photo, id) : null;
  if (!id) return null;
  return (
    <div className="pt-2 pr-6 pointer-coarse:pr-11">
      <Button
        variant="outline"
        data-open-mask
        onClick={() => pressTool(photo.id, MASK_TOOL)}
        className="h-9 w-full justify-start gap-2 rounded-lg px-2.5 text-(length:--text-ui) font-normal pointer-coarse:h-11"
      >
        <VenetianMaskIcon className="size-4 text-muted-foreground" />
        <span className="flex-1 text-left">
          {mask && mask.is !== 'none' ? t('Mask') : t('Add a mask')}
        </span>
        {mask?.off ? (
          <span className="text-xs text-muted-foreground">{t('Off')}</span>
        ) : shortcut ? (
          <Kbd>{shortcut}</Kbd>
        ) : null}
      </Button>
    </div>
  );
}

/** The values a target has: the photo's light and color, or a layer's own part and its whole form. */
function TargetValues({ photo }: { photo: Photo }) {
  const { target } = useTarget(photo);
  const beside = useLayout() === 'wide';
  // Nothing is typed yet: the others that are about text are beside it.
  const held = toolOf(useHeldTool(photo.id));
  const typing = held?.kind === 'held' && held.id === TYPE ? held : null;
  if (target.kind === 'photo') {
    return (
      <>
        {typing ? (
          <div data-text-tools className="flex flex-wrap gap-1 pb-3">
            <GroupTools photoId={photo.id} tool={typing} />
          </div>
        ) : null}
        <div
          className={cn(
            'pb-2',
            // Over what scrolls under it, to the column's edges.
            beside &&
              'sticky -top-1 z-20 -mt-1 -mr-2 -ml-4 bg-sidebar pt-1 pr-2 pl-4',
          )}
        >
          <PhotoHistogram photo={photo} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <AutoButton photo={photo} />
          <CutOut
            photo={photo}
            onPaint={(id) =>
              openMask(photo.id, id, () =>
                selectOne(photo.id, { kind: 'step', stepId: id }),
              )
            }
          />
          {/* What the Add sheet adds once its model is here. */}
          <ThingCard
            photoId={photo.id}
            things={['blur-depth']}
            className="basis-full"
          />
        </div>
        <Develop
          photo={photo}
          autoWhiteBalance={<AutoWhiteBalance photo={photo} />}
        />
      </>
    );
  }
  if (target.kind === 'area') {
    return (
      <div className="pr-2">
        <AreaWork photo={photo} />
        <EdgeGroup photo={photo} />
      </div>
    );
  }
  if (target.kind === 'many') {
    return (
      <>
        <CombineMany photo={photo} />
        <MockupButton photo={photo} />
      </>
    );
  }
  if (target.kind !== 'step') return null;
  return (
    <>
      <LaidTogether photo={photo} ids={[target.step.id]} />
      <StepValues photo={photo} step={target.step} />
      <MaskLine photo={photo} step={target.step} />
      <BendButtons photo={photo} />
      <MockupButton photo={photo} />
      <WrapPart photo={photo} step={target.step} />
      <OnlyBelow photo={photo} step={target.step} />
    </>
  );
}

/** What several picked together can be made: one shape of them. */
function CombineMany({ photo }: { photo: Photo }) {
  const ids = usePicked((s) => s.ids);
  return (
    <>
      {/* Other things picked line up to each other again. */}
      <AlignPart key={ids.join(' ')} photo={photo} ids={ids} />
      <PlacePart photo={photo} ids={ids} />
      <ManyValues photo={photo} ids={ids} omit={formLeavesOut(photo)} />
      <LaidTogether photo={photo} ids={onlyThings(photo, ids)} />
      <CombinePart photo={photo} ids={ids} />
      <EffectsOfMany photo={photo} ids={ids} />
    </>
  );
}

/** What a layer's form leaves out: its mask, where that has a tool of its own, as where a retouching layer works has. */
const maskKeys = (step: Step): readonly string[] => {
  const spec = getLayerSpec(layerKindOf(step.toolId) ?? '');
  return !spec || (spec.maskIsInput && !spec.retouch)
    ? []
    : Object.keys(layerSchema(spec)).filter((key) => key.startsWith('mask'));
};

/** A layer's effects and how it is laid have a part of their own. */
const STYLE_KEYS = Object.keys(STYLE_PROPS);

/** What a layer's form leaves out, for having it elsewhere in the column. */
const formLeavesOut = (photo: Photo) => (step: Step) => [
  ...(omittedOf(step, ownPartFor(step, photo)) ?? []),
  ...LOOK_KEYS,
  ...STYLE_KEYS,
  ...maskKeys(step),
  ...(placedBox(step) ? [PLACE_KEY] : []),
];

/** A layer's own part, and its whole form. */
function StepValues({ photo, step }: { photo: Photo; step: Step }) {
  const t = useT();
  const own = ownPartFor(step, photo);
  return (
    <section aria-label={t(getTool(step.toolId)?.name ?? msg('Layer'))}>
      {own ? (
        // As wide as the form's rows, clear of the room for their resets.
        <div data-own-part className="pr-6 pb-4 pointer-coarse:pr-11">
          {own.name ? (
            <h3 className="flex h-10 items-center text-xs font-medium whitespace-nowrap">
              {t(own.name)}
            </h3>
          ) : null}
          <own.Part photo={photo} step={step} />
        </div>
      ) : null}
      <PlacePart photo={photo} ids={[step.id]} />
      <div className="pr-6 pointer-coarse:pr-11">
        <LookPart key={step.id} photo={photo} step={step} />
      </div>
      <EffectsPart key={`${step.id} effects`} photo={photo} id={step.id} />
      <FitPart photo={photo} id={step.id} />
      <ToolForm
        key={step.id}
        photo={photo}
        step={step}
        idPrefix="column"
        omit={formLeavesOut(photo)(step)}
      />
    </section>
  );
}

/**
 * What the column says of what it is about: the options of the tool in hand
 * (`tool`: one that has any); else every feature, or what one asks for,
 * when opened; else its values and what can be done with it.
 */
function Shown({ photo, tool }: { photo: Photo; tool: HeldTool | null }) {
  const view = useOpenedView(photo.id);
  useEscape('form', () => view !== null && closeView());
  if (tool) return <Options photo={photo} tool={tool} />;
  if (view === 'all') return <AllFeatures photo={photo} />;
  if (view) return <FeatureValues photo={photo} id={view} />;
  return (
    <>
      <TargetValues photo={photo} />
      <FeatureList photo={photo} />
    </>
  );
}

/** `Shown`, scrolling on its own; `data-bar` names what it is of, by kind. */
export function Values({
  photo,
  tool,
  className,
}: {
  photo: Photo;
  tool: HeldTool | null;
  className?: string;
}) {
  const { target } = useTarget(photo);
  const view = useOpenedView(photo.id);
  const tall = useScopeLook((s) => SCOPE_TALL[s.view]);
  // The histogram stays on top beside the photo; where the values have
  // little height, under it, it scrolls with them.
  const over =
    useLayout() === 'wide' && !tool && !view && target.kind === 'photo';
  const of =
    tool?.id ??
    (target.kind === 'step'
      ? (ownPartFor(target.step, photo)?.id ?? 'effect')
      : target.kind);
  return (
    <div
      data-bar={of}
      // Another thing's values start at their top; a tool for the photo has
      // the same whatever is selected.
      key={
        tool?.on === 'photo'
          ? of
          : `${of} ${target.kind === 'step' ? target.step.id : ''} ${view}`
      }
      style={
        { '--over': over ? `${tall + ROUND_SCOPE}rem` : '0px' } as CSSProperties
      }
      onPointerDownCapture={pressedValue}
      className={cn(
        // Its own height is what the curve in it is made to fit; a tool's
        // sheet on a phone is as tall as its options.
        !tool && '[container-type:size]',
        // What stays on top in it is under the column's own edge.
        'finger-tall isolate min-h-0 flex-1 scroll-pt-(--over) overflow-y-auto px-4 pt-1 pr-2 pb-4 scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent',
        className,
      )}
    >
      <Shown photo={photo} tool={tool} />
    </div>
  );
}
