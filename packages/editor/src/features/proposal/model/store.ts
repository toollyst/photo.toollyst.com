import { type Edit, type PhotoDocument, sameSteps, settle } from '@photo/doc';
import { create } from 'zustand';
import { usePhotoStore } from '../../../entities/photo';

/*
 * Changes an agent drafted and the person has not accepted yet. A proposal
 * is the photo's document with those changes applied; the photo itself stays
 * as it is until Accept, which commits the draft as one edit (one undo).
 * Whoever proposes (an outside agent, later the AI panel) uses this same
 * state, and so does the bar that shows it.
 */

export type Proposal = {
  /** Who proposes it, as the person reads it: "Claude". */
  by: string;
  /** The photo's document when the first change was drafted. */
  base: PhotoDocument;
  /** The photo with every proposed change. */
  draft: PhotoDocument;
  /** What each change did, in order: "Add Blur". */
  labels: string[];
};

type ProposalState = {
  /** By photo id. */
  proposals: Record<string, Proposal>;
  /** Drafts one more change of a photo. */
  propose: (photoId: string, by: string, edit: Edit<unknown>) => void;
  /** Commits the draft to the photo: one edit, one undo. */
  accept: (photoId: string) => void;
  discard: (photoId: string) => void;
};

const documentOf = (photo: PhotoDocument): PhotoDocument => ({
  steps: photo.steps,
  groups: photo.groups,
  selection: photo.selection,
  ...(photo.area ? { area: photo.area } : {}),
  ...(photo.channels?.length ? { channels: photo.channels } : {}),
  ...(photo.library ? { library: photo.library } : {}),
  ...(photo.layout ? { layout: photo.layout } : {}),
});

/** What undo calls an accepted proposal. */
const proposalLabel = ({ labels, by }: Proposal) =>
  labels.length === 1 ? labels[0] : `${labels.length} changes by ${by}`;

export const useProposalStore = create<ProposalState>()((set, get) => ({
  proposals: {},

  propose: (photoId, by, edit) => {
    const photo = usePhotoStore.getState().photos[photoId];
    if (!photo) return;
    const pending = get().proposals[photoId];
    // A proposal stands on the photo as it was drafted on; once the photo
    // has changed under it, a new one starts from the photo as it is.
    const current =
      pending && sameSteps(pending.base, photo) ? pending : undefined;
    const base = current?.base ?? documentOf(photo);
    const draft = settle(current?.draft ?? base, edit);
    set((state) => ({
      proposals: {
        ...state.proposals,
        [photoId]: {
          by,
          base,
          draft,
          labels: [...(current?.labels ?? []), edit.label],
        },
      },
    }));
  },

  accept: (photoId) => {
    const proposal = get().proposals[photoId];
    if (!proposal) return;
    get().discard(photoId);
    usePhotoStore.getState().edit(photoId, (photo) =>
      // Only onto the photo it was drafted on.
      sameSteps(proposal.base, photo)
        ? {
            label: proposalLabel(proposal),
            steps: proposal.draft.steps,
            groups: proposal.draft.groups,
            selection: proposal.draft.selection,
            area: proposal.draft.area ?? null,
            channels: proposal.draft.channels ?? [],
            library: proposal.draft.library ?? {},
            layout: proposal.draft.layout ?? {},
            result: undefined,
          }
        : null,
    );
  },

  discard: (photoId) =>
    set((state) => {
      if (!state.proposals[photoId]) return state;
      const { [photoId]: _gone, ...proposals } = state.proposals;
      return { proposals };
    }),
}));

/**
 * A photo's document as an agent reads it: with what is proposed, while the
 * proposal still stands on the photo as it is.
 */
export function proposedDocument(
  photoId: string,
): { document: PhotoDocument; proposed: boolean } | null {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return null;
  const proposal = useProposalStore.getState().proposals[photoId];
  return proposal && sameSteps(proposal.base, photo)
    ? { document: proposal.draft, proposed: true }
    : { document: documentOf(photo), proposed: false };
}

/**
 * Drops proposals the photo has moved on from: once the person edits a
 * photo (or closes it), what was drafted on its earlier state no longer
 * applies. Returns the function that stops watching.
 */
export function startProposalSync(): () => void {
  return usePhotoStore.subscribe((state, before) => {
    if (state.photos === before.photos) return;
    const { proposals, discard } = useProposalStore.getState();
    for (const [photoId, proposal] of Object.entries(proposals)) {
      const photo = state.photos[photoId];
      if (photo === before.photos[photoId]) continue;
      if (!photo || !sameSteps(proposal.base, photo)) discard(photoId);
    }
  });
}
