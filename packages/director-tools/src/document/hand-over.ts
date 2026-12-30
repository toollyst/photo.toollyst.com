// How every edit tool hands its edit over: worked out from the photo as the
// calls before it left it, given to the window (which drafts or commits
// it), and said back as what changed, not the whole photo. One copy for
// every group of tools.

import {
  EDIT_META,
  type JsonObject,
  jsonResult,
  type ToolContext,
  type ToolResult,
  throwIfCanceled,
} from '@photo/director-mcp';
import {
  diffDocuments,
  documentAssets,
  type Edit,
  type Flow,
  type FlowProblem,
  isFlowProblem,
  type PhotoDocument,
  type Prepared,
  sameArea,
  sameKept,
  sameSteps,
  settle,
  withinLocks,
} from '@photo/doc';

import { takeHeldAssets } from '../assets';
import { describeArea } from './area-said';
import type { Editing } from './deps';
import { describeDiff } from './describe';
import { photoOf } from './target';

/** What else a tool says when it hands an edit over. */
type HandOverOptions = {
  /** The note when nothing would change. */
  unchanged?: string;
  /** The edit is of the area selection: a change to it counts, and the result says it. */
  area?: boolean;
  /**
   * `more` says what the edit added (a trace's paths, counted when many),
   * so the result leaves the diff's `added` out: it grows with them.
   */
  addedSaid?: boolean;
};

/**
 * Works out an edit of a photo (`photoId`, null for the one being edited)
 * and hands it to the window. `more` adds to the result what the caller
 * wants to know about the photo afterwards. A result saying nothing
 * changed when the edit is null or changes nothing.
 */
export type HandOver = <R>(
  context: ToolContext,
  photoId: string | null,
  make: (photo: PhotoDocument, others: string[]) => Edit<R> | null,
  more?: (after: PhotoDocument, made: Edit<R>) => JsonObject,
  options?: HandOverOptions,
) => Promise<ToolResult>;

export type EditHelpers = {
  edit: HandOver;
  /** The id of the step an edit added (its result), and of the layer it sits on if any. */
  added: (after: PhotoDocument, made: Edit<string>) => JsonObject;
};

const UNCHANGED = 'Nothing changed: the photo already is that way.';

export function editHelpers(deps: Editing): EditHelpers {
  const edit: HandOver = async (
    context,
    photoId,
    make,
    more = () => ({}),
    { unchanged = UNCHANGED, area = false, addedSaid = false } = {},
  ) => {
    // The one door to the window's edits: a tool that also reads (scope
    // 'read') never lets a caller that may only look draft anything.
    if (!context.caller.scopes.includes('propose')) {
      throw new Error(
        'Not allowed: editing needs permission to propose changes (Propose or Auto), which this connection does not have.',
      );
    }
    const { photo, others } = photoOf(deps, context, photoId);
    const before = photo.document;
    const made = make(before, others);
    const after = made ? settle(before, made) : null;
    const kept = made && withinLocks(before, made).kept;
    const locked =
      kept &&
      `Locked (${kept.what === 'all' ? 'all of it' : kept.what}), so left as it was: ${kept.ids.join(', ')}. layer { action: "unlock" } unlocks it; ask the person first if they locked it.`;
    if (
      !made ||
      !after ||
      (sameSteps(after, before) &&
        sameKept(after, before) &&
        (!area || sameArea(after, before)))
    ) {
      return jsonResult({
        changed: false,
        photoId: photo.id,
        note: locked || unchanged,
      });
    }
    // Files the input made (a .cube's table) go with the edit that names them.
    const files = takeHeldAssets(documentAssets(after));
    const handed = Object.keys(files).length
      ? { ...made, assets: { ...made.assets, ...files } }
      : made;
    // Worked out for a script that is over, or a call that was canceled,
    // whose answer (a model's, a font's) came late: nothing is made of it.
    throwIfCanceled(context.signal);
    const taken = await deps.apply(context, photo.id, handed);
    const { added, ...diff } = describeDiff(
      after,
      diffDocuments(before, after),
    );
    return jsonResult(
      {
        changed: true,
        photoId: photo.id,
        did: made.label,
        proposed: taken === 'proposed',
        ...(locked ? { note: locked } : {}),
        ...more(after, made),
        ...(area ? { area: after.area ? describeArea(after.area) : null } : {}),
        // What changed, not the whole photo: get_photo reads the rest.
        ...(added && !addedSaid ? { added } : {}),
        ...diff,
      },
      { _meta: { [EDIT_META]: { photoId: photo.id, label: made.label } } },
    );
  };

  const added = (after: PhotoDocument, made: Edit<string>): JsonObject => {
    const step = after.steps.find((each) => each.id === made.result);
    const group = step?.groupId ? after.groups[step.groupId] : undefined;
    return {
      ...(step ? { stepId: step.id } : {}),
      ...(group?.board ? { layerId: group.id } : {}),
    };
  };

  return { edit, added };
}

/** What the agent is told when the layers a flow read changed while the window worked. */
export const CHANGED_MEANWHILE =
  'The layers this works on changed while it was being worked out (another call, or the person). Nothing changed: read the photo again and try again.';

/**
 * What a flow of doc prepared (an edit that needed the window
 * first), to hand over; throws its problem in the agent's words, and
 * throws when what it read changed before it is handed over.
 */
export function preparedOr<R>(
  flow: Flow<R>,
  say: (problem: FlowProblem) => string,
): Prepared<R> {
  if (isFlowProblem(flow)) throw new Error(say(flow));
  const { still, make } = flow;
  if (!still) return flow;
  return {
    ...flow,
    make: (now, others) => {
      if (!still(now)) throw new Error(CHANGED_MEANWHILE);
      return make(now, others);
    },
  };
}
