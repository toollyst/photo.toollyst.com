import {
  allKept,
  changesBy,
  type Edit,
  type PhotoDocument,
  rebaseDraft,
  settleOn,
} from '@photo/doc';
import { create } from 'zustand';
import {
  keepEditAssets,
  type Photo,
  photoDocument,
  usePhotoStore,
} from '../../../entities/photo';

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
  /** The photo's document when the last change was drafted. */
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

const documentOf = photoDocument;

/** What undo calls an accepted proposal. */
const proposalLabel = ({ labels, by }: Proposal) =>
  labels.length === 1 ? labels[0] : changesBy(labels.length, by);

export const useProposalStore = create<ProposalState>()((set, get) => ({
  proposals: {},

  propose: (photoId, by, edit) => {
    const photo = usePhotoStore.getState().photos[photoId];
    if (!photo) return;
    // Files it brings (a .cube's table) are kept for its preview too.
    keepEditAssets(edit.assets);
    const pending = get().proposals[photoId];
    // A proposal stands on the photo while what it changed is as it was
    // drafted on, brought onto what the person changed meanwhile; once the
    // photo has changed under it, a new one starts from the photo as it is.
    const merged = pending
      ? rebaseDraft(pending.base, pending.draft, documentOf(photo))
      : null;
    const current = merged ? pending : undefined;
    const base = documentOf(photo);
    const draft = settleOn(merged ?? base, edit, photo.source);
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
    const make = (photo: Photo) => {
      // What it changed, onto the photo as it is: what the person changed
      // meanwhile stays. Only while it still stands.
      const merged = rebaseDraft(
        proposal.base,
        proposal.draft,
        documentOf(photo),
      );
      return merged
        ? {
            label: proposalLabel(proposal),
            steps: merged.steps,
            groups: merged.groups,
            selection: merged.selection,
            area: merged.area ?? null,
            ...allKept(merged),
            result: undefined,
            // Each drafted edit kept the layers on its crops, and what is
            // locked as it was then.
            placed: true as const,
            overLocks: true as const,
          }
        : null;
    };
    usePhotoStore.getState().edit(photoId, make, { apart: true });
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
  const merged =
    proposal && rebaseDraft(proposal.base, proposal.draft, documentOf(photo));
  return merged
    ? { document: merged, proposed: true }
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
      if (
        !photo ||
        !rebaseDraft(proposal.base, proposal.draft, documentOf(photo))
      ) {
        discard(photoId);
      }
    }
  });
}
