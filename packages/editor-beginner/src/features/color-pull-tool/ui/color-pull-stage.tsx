'use client';

import { heldOwn, ownStep } from '@photo/doc';
import {
  cn,
  flatAt,
  type Photo,
  putDown,
  type ToolStageProps,
  translate,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { toast } from '@photo/ui/components/toast';
import {
  type KeyboardEvent,
  type PointerEvent,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import {
  type Place,
  placeByKey,
  placeOn,
  useStageFocus,
} from '../../../shared/lib/stage/stage-places';
import {
  colorRead,
  followColor,
  type Read,
  useStepColor,
} from '../../../shared/lib/step-color';
import { showColumnForLayer } from '../../../shared/model/column';
import { ownLayer, selectedLayer } from '../../../shared/model/layer-values';
import {
  type Band,
  GRAY_TOOL,
  isColorlessProfile,
  MIXER_TOOL,
  useColorView,
} from '../../../shared/model/stage/color-view';
import { useTarget } from '../../../shared/model/stage/looking';
import { triedHeld } from '../../../shared/model/tools/held';
import {
  hasColor,
  type Pulled,
  pulledInGray,
  pulledInMixer,
  pulledTo,
} from '../lib/pull';

const say = (title: string, description?: string) =>
  toast.add({ type: 'info', title, description });

/** Dragging a color of the photo: one drag is one undo. */
export function ColorPullStage({ photoId }: ToolStageProps) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  return photo ? <Stage photo={photo} /> : null;
}

/** The layer dragged in: the mixer or black & white selected, else the photo's own of the two, gray while it is. */
function useLayer(photo: Photo) {
  const { target } = useTarget(photo);
  if (
    target.kind === 'step' &&
    (target.step.toolId === MIXER_TOOL || target.step.toolId === GRAY_TOOL)
  ) {
    const { toolId } = target.step;
    return { toolId, layer: selectedLayer(photo, target.step) };
  }
  const toolId = ownStep(photo, GRAY_TOOL)?.enabled ? GRAY_TOOL : MIXER_TOOL;
  return { toolId, layer: ownLayer(photo, toolId) };
}

function Stage({ photo }: { photo: Photo }) {
  const t = useT();
  const stage = useRef<HTMLButtonElement>(null);
  const { toolId, layer } = useLayer(photo);
  const own = layer.laid === null;
  const color = useStepColor(photo, layer.into, own);
  const [busy, setBusy] = useState(false);
  const [at, setAt] = useState<Place | null>(null);
  useStageFocus(stage);
  // As they are when the color is here: a press can wait for it.
  const latest = useRef({ photo, layer });
  useLayoutEffect(() => {
    latest.current = { photo, layer };
  });

  /** Nothing can be dragged now, whatever is under the pointer; why is said. */
  const refused = (): boolean => {
    if (busy) return true;
    if (own && heldOwn(photo, [toolId]).length) {
      // The photo's values say why, and turn it back on.
      showColumnForLayer();
      triedHeld();
      putDown(photo.id);
      return true;
    }
    return false;
  };

  /** What a color moves; null, and why is said, where there is nothing. */
  const take = (read: Read): Pulled[] | null => {
    const seen = colorRead(
      read,
      translate(
        'The photo’s color is of the empty canvas. Select what is on it and add Color mixer over it.',
      ),
    );
    if (!seen) return null;
    const { photo, layer } = latest.current;
    if (!hasColor(seen)) {
      if (isColorlessProfile(photo)) {
        say(
          translate('The profile is black and white, so there is no color.'),
          translate('Pick another profile, on the line of Light.'),
        );
      } else {
        say(
          translate('There is hardly any color there'),
          translate('Press on a color of the photo.'),
        );
      }
      return null;
    }
    const pulled =
      toolId === GRAY_TOOL
        ? pulledInGray(seen, layer.values)
        : pulledInMixer(seen, useColorView.getState().pull, layer.values);
    const [most] = pulled;
    useColorView.setState({
      moving: pulled.map(({ key }) => key),
      ...(toolId === MIXER_TOOL
        ? { band: most.key.replace(/[A-Z].*$/, '') as Band }
        : {}),
    });
    return pulled;
  };

  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0 || !event.isPrimary) return;
    const place = placeOn(stage.current, flatAt(event).x, flatAt(event).y);
    if (!place || refused()) return;
    const { clientY } = event;
    followColor(event, color.read(place), {
      take,
      busy: setBusy,
      of: layer.laid === null ? [] : [layer.laid],
      move: (pulled, moved) =>
        latest.current.layer.set(
          pulledTo(pulled, Math.round(clientY - flatAt(moved).y)),
          { dragging: true },
        ),
      end: () => useColorView.setState({ moving: [] }),
    });
  };

  const onKeyDown = async (event: KeyboardEvent) => {
    const place = placeByKey(event, at);
    if (place) {
      setAt(place);
      return;
    }
    if ((event.key !== 'Enter' && event.key !== ' ') || !at) return;
    event.preventDefault();
    event.stopPropagation();
    if (refused()) return;
    const read = color.read(at);
    setBusy(true);
    const pulled = take(await read);
    setBusy(false);
    useColorView.setState({ moving: [] });
    if (!pulled) return;
    showColumnForLayer();
    // Its slider once it is drawn: the arrows are its from here.
    requestAnimationFrame(() =>
      requestAnimationFrame(() =>
        document
          .querySelector<HTMLElement>(
            `[data-value="${pulled[0].key}"] [data-slot="slider"] input`,
          )
          ?.focus(),
      ),
    );
  };

  return (
    <button
      ref={stage}
      type="button"
      data-color-pull
      aria-label={t('Drag a color on the photo')}
      aria-busy={busy}
      className={cn(
        'absolute inset-0 h-full w-full touch-none appearance-none bg-transparent outline-none focus-visible:ring-2 focus-visible:ring-ring',
        busy ? 'cursor-progress' : 'cursor-ns-resize',
      )}
      onPointerDown={onPointerDown}
      onPointerMove={() => at && setAt(null)}
      onKeyDown={onKeyDown}
    >
      {at ? (
        <span
          aria-hidden="true"
          style={{ left: `${at.x * 100}%`, top: `${at.y * 100}%` }}
          className="absolute size-3 -translate-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_black]"
        />
      ) : null}
    </button>
  );
}
