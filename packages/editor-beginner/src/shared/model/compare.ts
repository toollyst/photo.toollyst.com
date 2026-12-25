import {
  heldTool,
  putDown,
  type StageCompare,
  type StageView,
  toolOf,
  usePhotoStore,
  useProposalStore,
  useStageView,
  useTools,
  zoomStage,
} from '@photo/editor';
import { create } from 'zustand';

/*
 * The photo compared with how it was, for as long as that is on: in two by
 * a line, or two pictures side by side. The photo is set and undone as
 * ever, and only that side follows; nothing on it is pressed, so what
 * draws or drags on it ends it, and so does what an agent proposes.
 */

type How = StageCompare['how'];

type Compared = {
  photoId: string;
  how: How;
  /** The view as it was before, to come back to; null: fitted. */
  view: StageView | null;
};

const useCompared = create<{ on: Compared | null }>(() => ({ on: null }));

/** How a photo is compared now; null: it isn't. */
export const useComparing = (photoId: string): How | null =>
  useCompared(({ on }) => (on?.photoId === photoId ? on.how : null));

export const comparing = (photoId: string): How | null => {
  const { on } = useCompared.getState();
  return on?.photoId === photoId ? on.how : null;
};

/** Whether the tool in hand has the photo to itself: it draws or drags on it. */
const drawsOn = (photoId: string) => {
  const tool = toolOf(heldTool(photoId));
  return tool?.kind === 'held' && !!tool.Stage && !tool.inValues;
};

const proposedOn = (photoId: string) =>
  photoId in useProposalStore.getState().proposals;

/** Compares a photo this way, or another way than it is. */
export function compare(photoId: string, how: How) {
  if (proposedOn(photoId)) return;
  const { on } = useCompared.getState();
  if (on?.photoId === photoId) {
    useCompared.setState({ on: { ...on, how } });
    return;
  }
  if (drawsOn(photoId)) putDown(photoId);
  const view = useStageView.getState().views[photoId] ?? null;
  useCompared.setState({ on: { photoId, how, view } });
}

/** The photo alone again, its view as it was. */
export function endCompare(photoId: string): boolean {
  const { on } = useCompared.getState();
  if (on?.photoId !== photoId) return false;
  useCompared.setState({ on: null });
  if (on.view) useStageView.getState().set(photoId, on.view);
  else zoomStage(photoId, 'fit');
  return true;
}

/** Compares it this way, or no more when that is how it is compared. */
export const toggleCompare = (photoId: string, how: How) =>
  comparing(photoId) === how ? endCompare(photoId) : compare(photoId, how);

const check = () => {
  const { on } = useCompared.getState();
  if (!on) return;
  const { photoId } = on;
  if (!usePhotoStore.getState().photos[photoId]) {
    useCompared.setState({ on: null });
  } else if (drawsOn(photoId) || proposedOn(photoId)) endCompare(photoId);
};
useTools.subscribe(check);
useProposalStore.subscribe(check);
usePhotoStore.subscribe((now, before) => {
  if (now.photos !== before.photos) check();
});
