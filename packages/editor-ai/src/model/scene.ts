import type { RunNarrator } from '@photo/director-tools';
import { noteEditedBy, usePhotoStore, useProposalStore } from '@photo/editor';
import { toast } from '@photo/ui/components/toast';
import type { SceneStep } from '@photo/ui-scene';
import { create } from 'zustand';

import { callWords } from '../lib/call-words';
import { changesText as changes } from '../lib/words';
import type { LoggedCall } from './call-log';

/*
 * What an agent is doing, as the person watches it: one turn at a time,
 * from its first call until it has been quiet for a moment. A script that
 * says what it does (`run`'s say, steps and asked) tells it; otherwise the
 * calls themselves make the lines. Nothing here holds the photo.
 */

/** How long an agent is quiet before its turn is over. */
const QUIET_MS = 2500;

export type Turn = {
  agentId: string;
  /** The agent's name: "Claude Desktop". */
  by: string;
  /** The person's request, as the agent put it. */
  asked: string | null;
  /** The agent's sentence to the person. */
  say: string | null;
  steps: SceneStep[];
  /** The steps are the agent's own (a script named them). */
  told: boolean;
  /** Stops the script under way. */
  stop: (() => void) | null;
  /** Calls under way. */
  busy: number;
  /** Changes it made or drafted. */
  changed: number;
  /** Each photo's undo depth when the turn began. */
  undoFrom: Record<string, number>;
  /** It hung up on a call, which finished all the same. */
  away: boolean;
  ended: boolean;
};

/** A line for Connections' "Today" that is the person's, not a call. */
type SceneNote = { at: number; agentId: string; what: string };

type SceneState = {
  turn: Turn | null;
  /** The layer over the editor (07–09) shows. */
  shown: boolean;
  /** An agent connected over an open photo, and has not started yet (07). */
  hello: { agentId: string; by: string } | null;
  /** Claude Desktop went away while the editor was open (16). */
  closed: { agentId: string; by: string } | null;
  notes: SceneNote[];
};

export const useScene = create<SceneState>()(() => ({
  turn: null,
  shown: false,
  hello: null,
  closed: null,
  notes: [],
}));

let quiet: ReturnType<typeof setTimeout> | undefined;

const update = (change: (turn: Turn) => Partial<Turn>) =>
  useScene.setState(({ turn }) =>
    turn ? { turn: { ...turn, ...change(turn) } } : {},
  );

/** Each open photo's undo depth now. */
function undoDepths() {
  const { order, undoStack } = usePhotoStore.getState();
  return Object.fromEntries(
    order.map((id) => [id, undoStack[id]?.length ?? 0]),
  );
}

/** The steps with the working one done and the next one working. */
function advance(steps: SceneStep[], tool: string): SceneStep[] {
  const at = steps.findIndex((step) => step.state === 'working');
  // The last step stays under way until the script ends.
  if (at < 0 || at === steps.length - 1) {
    return steps.map((step, index) =>
      index === at && !step.tool ? { ...step, tool } : step,
    );
  }
  return steps.map((step, index) =>
    index === at
      ? { ...step, state: 'done', tool: step.tool ?? tool }
      : index === at + 1
        ? { ...step, state: 'working' }
        : step,
  );
}

const allDone = (steps: SceneStep[]): SceneStep[] =>
  steps.map((step) =>
    step.state === 'done' ? step : { ...step, state: 'done' },
  );

/** A call starts: the agent's turn begins, or goes on. */
export function beginCall(agentId: string, by: string) {
  clearTimeout(quiet);
  const { turn } = useScene.getState();
  if (turn && !turn.ended && turn.agentId === agentId) {
    update(({ busy }) => ({ busy: busy + 1 }));
    return;
  }
  useScene.setState({
    turn: {
      agentId,
      by,
      asked: null,
      say: null,
      steps: [],
      told: false,
      stop: null,
      busy: 1,
      changed: 0,
      undoFrom: undoDepths(),
      away: false,
      ended: false,
    },
    // A new turn is shown, over whatever photo is open.
    shown: true,
    hello: null,
    closed: null,
  });
}

/** A call ends; once the agent is quiet for a moment, its turn is over. */
export function endCall() {
  update(({ busy }) => ({ busy: Math.max(0, busy - 1) }));
  if (useScene.getState().turn?.busy) return;
  clearTimeout(quiet);
  quiet = setTimeout(finishTurn, QUIET_MS);
}

/** A call made outside a script, as recorded: a line of its own. */
export function noteCall(call: LoggedCall) {
  const { turn } = useScene.getState();
  if (!turn || turn.ended || call.run || call.kind !== 'external') return;
  if (call.outcome !== 'ok') return;
  const name = callWords(call);
  update(({ steps, told, changed }) => ({
    changed: changed + (call.did ? 1 : 0),
    steps:
      told || !name
        ? steps
        : [...steps, { name, tool: call.tool, state: 'done' }],
  }));
}

/** The agent hung up on a call that finished all the same: its turn's end says so. */
export function noteHungUp(agentId: string) {
  const { turn } = useScene.getState();
  if (turn && !turn.ended && turn.agentId === agentId)
    update(() => ({ away: true }));
}

/** What a script tells the window it does (the run tool's narration). */
export const sceneNarrator: RunNarrator = {
  start({ by, asked, say, steps, stop }) {
    const { turn } = useScene.getState();
    if (!turn || turn.ended || turn.agentId !== by.id) return;
    update((current) => ({
      asked: asked ?? current.asked,
      say: say ?? current.say,
      stop,
      ...(steps.length
        ? {
            told: true,
            steps: [
              ...allDone(current.steps),
              ...steps.map(
                (name, index): SceneStep => ({
                  name,
                  state: index === 0 ? 'working' : 'pending',
                }),
              ),
            ],
          }
        : {}),
    }));
  },
  change(_runId, { tool, did }) {
    update(({ steps, told, changed }) => ({
      changed: changed + 1,
      steps: told
        ? advance(steps, tool)
        : [
            ...steps,
            {
              name: did ?? callWords({ tool, did: null }) ?? tool,
              tool,
              state: 'done',
            },
          ],
    }));
  },
  end(_runId, { error }) {
    update(({ steps }) => ({
      stop: null,
      steps: error
        ? steps.map((step) =>
            step.state === 'working' ? { ...step, state: 'pending' } : step,
          )
        : allDone(steps),
    }));
  },
};

/** The person's own line for Connections' "Today". */
function note(agentId: string, what: string) {
  useScene.setState(({ notes }) => ({
    notes: [...notes, { at: Date.now(), agentId, what }].slice(-50),
  }));
}

/**
 * The turn is over. A suggestion on the open photo waits for the person
 * (09); changes made directly are told with an Undo, and the layer steps
 * aside; anything else stays said until the person goes back.
 */
function finishTurn() {
  const { turn } = useScene.getState();
  if (!turn || turn.ended) return;
  update(({ steps }) => ({ ended: true, stop: null, steps: allDone(steps) }));
  const { activeId, undoStack } = usePhotoStore.getState();
  const proposal = activeId
    ? useProposalStore.getState().proposals[activeId]
    : undefined;
  if (proposal && proposal.by === turn.by) return;
  const made = Object.entries(turn.undoFrom).flatMap(([photoId, from]) => {
    const now = undoStack[photoId]?.length ?? 0;
    return now > from ? [[photoId, now - from] as const] : [];
  });
  if (!made.length) return;
  useScene.setState({ shown: false });
  const count = Math.max(turn.changed, 1);
  toast.add({
    type: 'success',
    title: turn.away
      ? `${turn.by} went away, but made ${changes(count)}`
      : `${turn.by} made ${changes(count)}`,
    actionProps: {
      children: 'Undo',
      onClick: () => {
        const { undo } = usePhotoStore.getState();
        for (const [photoId, times] of made) {
          for (let n = 0; n < times; n++) undo(photoId);
        }
        note(turn.agentId, `You undid ${changes(count)}`);
      },
    },
  });
}

/** The photo's last undo entry, to tell whether an edit went in. */
export const lastEdit = (photoId: string) =>
  usePhotoStore.getState().undoStack[photoId]?.at(-1);

/**
 * Marks the photo's last edit as the agent's, with what it said. Only
 * when an edit went in since `before` (the last entry then): one that
 * changed nothing leaves the person's own edit as it was.
 */
export function noteAgentEdit(
  photoId: string,
  by: string,
  before: ReturnType<typeof lastEdit>,
) {
  const last = lastEdit(photoId);
  if (last === before) return;
  const { turn } = useScene.getState();
  // A script's edit went into the one before it.
  const edits = last?.id === before?.id ? (before?.note?.edits ?? 1) + 1 : 1;
  usePhotoStore.getState().noteLastEdit(photoId, {
    by,
    ...(turn?.say ? { say: turn.say } : {}),
    ...(edits > 1 ? { edits } : {}),
  });
  // Recent says so: "Edited with Claude".
  noteEditedBy(photoId, by);
}

/** Keep all (09): the suggestion becomes one edit, told with an Undo (10). */
export function keepSuggestion(photoId: string) {
  const proposal = useProposalStore.getState().proposals[photoId];
  if (!proposal) return;
  const { turn } = useScene.getState();
  const count = proposal.labels.length;
  const before = lastEdit(photoId);
  useProposalStore.getState().accept(photoId);
  noteAgentEdit(photoId, proposal.by, before);
  useScene.setState({ shown: false, turn: null });
  if (turn) note(turn.agentId, `You kept ${changes(count)}`);
  toast.add({
    type: 'success',
    title: `Kept ${changes(count)} from ${proposal.by}`,
    actionProps: {
      children: 'Undo',
      onClick: () => usePhotoStore.getState().undo(photoId),
    },
  });
}

/** Discard (09): the suggestion goes, the photo stays as it was. */
export function discardSuggestion(photoId: string) {
  const { turn } = useScene.getState();
  const count = useProposalStore.getState().proposals[photoId]?.labels.length;
  useProposalStore.getState().discard(photoId);
  useScene.setState({ shown: false, turn: null });
  if (turn && count) note(turn.agentId, `You discarded ${changes(count)}`);
}

/** Back to the dock: the layer steps aside; the agent keeps working. */
export const hideScene = () => useScene.setState({ shown: false });

/** Watch, from the dock: the layer again. */
export const showScene = () => useScene.setState({ shown: true });

/** An agent connected; over an open photo it says hello (07). */
export function agentConnected(agentId: string, by: string) {
  useScene.setState(({ turn }) =>
    turn && !turn.ended
      ? { closed: null }
      : usePhotoStore.getState().activeId
        ? { hello: { agentId, by }, shown: true, turn: null, closed: null }
        : { closed: null },
  );
}

/** Claude Desktop went away: its turn ends, and the editor says so (16). */
export function agentClosed(agentId: string, by: string) {
  clearTimeout(quiet);
  useScene.setState(({ turn, hello }) => ({
    turn: turn?.agentId === agentId ? null : turn,
    hello: hello?.agentId === agentId ? null : hello,
    shown: false,
    closed: { agentId, by },
  }));
}

export const dismissClosed = () => useScene.setState({ closed: null });

/** The person removed an agent: its hello and its turn go with it. */
export function agentRemoved(agentId: string) {
  if (useScene.getState().turn?.agentId === agentId) clearTimeout(quiet);
  useScene.setState(({ turn, hello, closed, shown }) => {
    const left = {
      turn: turn?.agentId === agentId ? null : turn,
      hello: hello?.agentId === agentId ? null : hello,
    };
    return {
      ...left,
      closed: closed?.agentId === agentId ? null : closed,
      shown: shown && (left.turn !== null || left.hello !== null),
    };
  });
}

/** Whether the AI's layer covers the editor: the dock steps aside. */
export const useAiOverlayOpen = () =>
  useScene((s) => s.shown && (s.turn !== null || s.hello !== null));
