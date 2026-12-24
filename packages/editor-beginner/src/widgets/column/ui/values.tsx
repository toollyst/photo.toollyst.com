'use client';

import {
  cn,
  type HeldTool,
  msg,
  type Photo,
  ToolForm,
  useEscape,
  useT,
} from '@photo/editor';
import { getTool } from '@photo/engine-tools';

import { CutOut } from '../../../features/cut-out';
import { Develop } from '../../../features/develop';
import { ownPartFor } from '../../../shared/lib/own-parts';
import { pressTool } from '../../../shared/lib/photo-layers';
import { useTarget } from '../../../shared/model/looking';
import { closeView, useOpenedView } from '../../../shared/model/opened-view';
import { BarChip } from '../../../shared/ui/glass';
import {
  AllFeatures,
  AutoButton,
  AutoWhiteBalance,
  FeatureList,
  FeatureValues,
} from './features';
import { toolsIn } from './tool-row';

/** The tools of the one in hand's group, to take another of them; nothing when it is alone. */
export function GroupTools({
  photoId,
  tool,
}: {
  photoId: string;
  tool: HeldTool;
}) {
  const t = useT();
  const all = toolsIn(tool.group);
  if (all.length < 2) return null;
  return all.map((each) => (
    <BarChip
      key={each.id}
      pressed={each.id === tool.id}
      onClick={() => each.id !== tool.id && pressTool(photoId, each.id)}
      className="shrink-0"
    >
      {t(each.name)}
    </BarChip>
  ));
}

/** A tool's options, in place of the values; its group's other tools over them. */
function Options({ photoId, tool }: { photoId: string; tool: HeldTool }) {
  const t = useT();
  const Own = tool.Options;
  return (
    <section
      aria-label={t(tool.name)}
      className="grid grid-cols-1 gap-4 pt-1 pr-2"
    >
      <div className="flex flex-wrap gap-1 empty:hidden">
        <GroupTools photoId={photoId} tool={tool} />
      </div>
      {Own ? <Own photoId={photoId} /> : null}
    </section>
  );
}

/** The values a target has: the photo's light and color, or a layer's own part and its whole form. */
function TargetValues({ photo }: { photo: Photo }) {
  const t = useT();
  const { target } = useTarget(photo);
  if (target.kind === 'photo') {
    return (
      <>
        <div className="flex flex-wrap items-center gap-2">
          <AutoButton photo={photo} />
          <CutOut photo={photo} />
        </div>
        <Develop
          photo={photo}
          autoWhiteBalance={<AutoWhiteBalance photo={photo} />}
        />
      </>
    );
  }
  if (target.kind !== 'step') return null;
  const { step } = target;
  const own = ownPartFor(step, photo);
  return (
    <section aria-label={t(getTool(step.toolId)?.name ?? msg('Layer'))}>
      {own ? (
        // As wide as the form's rows, clear of the room for their resets.
        <div className="pr-6 pb-4 pointer-coarse:pr-11">
          {own.name ? (
            <h3 className="flex h-10 items-center text-xs font-medium whitespace-nowrap">
              {t(own.name)}
            </h3>
          ) : null}
          <own.Part photo={photo} step={step} />
        </div>
      ) : null}
      <ToolForm
        key={step.id}
        photo={photo}
        step={step}
        idPrefix="column"
        omit={own?.omit}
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
  if (tool) return <Options photoId={photo.id} tool={tool} />;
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
  const of =
    tool?.id ??
    (target.kind === 'step'
      ? (ownPartFor(target.step, photo)?.id ?? 'effect')
      : target.kind);
  return (
    <div
      data-bar={of}
      // Another thing's values start at their top.
      key={`${of} ${target.kind === 'step' ? target.step.id : ''} ${view}`}
      className={cn(
        'min-h-0 flex-1 overflow-y-auto px-4 pt-1 pr-2 pb-4 scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent',
        className,
      )}
    >
      <Shown photo={photo} tool={tool} />
    </div>
  );
}
