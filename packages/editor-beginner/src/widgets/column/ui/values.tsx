'use client';

import {
  type HeldTool,
  msg,
  type Photo,
  ToolForm,
  toolOf,
  useEscape,
  useHeldTool,
  useT,
} from '@photo/editor';
import { getTool } from '@photo/engine-tools';

import { LightAndColor } from '../../../features/adjust-pop';
import { CutOut } from '../../../features/photo-bar';
import { ownPartFor } from '../../../shared/lib/own-parts';
import { pressTool } from '../../../shared/lib/photo-layers';
import { useTarget } from '../../../shared/model/looking';
import { closeView, useOpenedView } from '../../../shared/model/opened-view';
import { BarChip } from '../../../shared/ui/glass';
import {
  AllFeatures,
  AutoButton,
  FeatureList,
  FeatureValues,
} from './features';
import { toolsIn } from './tool-row';

/** A tool's options, in place of the values; its group's other tools over them. */
function Options({ photoId, tool }: { photoId: string; tool: HeldTool }) {
  const t = useT();
  const all = toolsIn(tool.group);
  const Own = tool.Options;
  return (
    <section
      aria-label={t(tool.name)}
      className="grid grid-cols-1 gap-4 pt-1 pr-2"
    >
      {all.length > 1 ? (
        <div className="flex flex-wrap gap-1">
          {all.map((each) => (
            <BarChip
              key={each.id}
              pressed={each.id === tool.id}
              onClick={() => each.id !== tool.id && pressTool(photoId, each.id)}
            >
              {t(each.name)}
            </BarChip>
          ))}
        </div>
      ) : null}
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
        <LightAndColor photo={photo} />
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
 * What the column says of what it is about: the options of the tool in
 * hand; else every feature, or what one asks for, when opened; else its
 * values and what can be done with it.
 */
export function Values({ photo }: { photo: Photo }) {
  const held = toolOf(useHeldTool(photo.id));
  const view = useOpenedView(photo.id);
  useEscape('form', () => view !== null && closeView());
  if (held?.kind === 'held' && held.Options) {
    return <Options photoId={photo.id} tool={held} />;
  }
  if (view === 'all') return <AllFeatures photo={photo} />;
  if (view) return <FeatureValues photo={photo} id={view} />;
  return (
    <>
      <TargetValues photo={photo} />
      <FeatureList photo={photo} />
    </>
  );
}
