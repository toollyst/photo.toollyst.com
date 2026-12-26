import { usePhotoStore } from '@photo/editor';
import type { PairedAgent } from '@photo/platform';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { aiStateOf } from '../src/model/agent-state';
import {
  beginCall,
  endCall,
  lastEdit,
  noteAgentEdit,
  noteCall,
  sceneNarrator,
  useScene,
} from '../src/model/scene';

const agent = (over: Partial<PairedAgent>): PairedAgent => ({
  id: 'a1',
  name: 'Claude Desktop',
  mode: 'propose',
  createdAt: 0,
  lastSeenAt: null,
  sessions: 0,
  app: null,
  latency: null,
  folders: [],
  shareLocation: true,
  ...over,
});

const by = { id: 'a1', kind: 'external' as const, name: 'Claude Desktop' };

const call = (tool: string, more: { did?: string; run?: string } = {}) => ({
  at: 0,
  by: 'Claude Desktop',
  agentId: 'a1',
  kind: 'external' as const,
  tool,
  outcome: 'ok' as const,
  did: more.did ?? null,
  run: more.run ?? null,
  sent: { tokens: 0, pictures: 0 },
});

beforeEach(() => {
  vi.useFakeTimers();
  useScene.setState({
    turn: null,
    shown: false,
    hello: null,
    closed: null,
    notes: [],
  });
});
afterEach(() => vi.useRealTimers());

describe('the orb', () => {
  test('is off without an agent, on with a session, working in a turn', () => {
    expect(aiStateOf([], false).state).toBe('off');
    expect(aiStateOf([agent({})], false).state).toBe('off');
    expect(aiStateOf([agent({ sessions: 1 })], false).state).toBe('on');
    expect(aiStateOf([agent({ sessions: 1 })], true).state).toBe('working');
  });

  test('says Claude Desktop is closed once it was seen and went away', () => {
    const desktop = agent({ app: 'claude-desktop', lastSeenAt: 5 });
    expect(aiStateOf([desktop], false)).toEqual({
      state: 'closed',
      agent: desktop,
    });
    // Claude Code has no app to reopen: it is simply not connected.
    expect(aiStateOf([agent({ lastSeenAt: 5 })], false).state).toBe('off');
  });
});

describe('a turn', () => {
  test('shows what a script says it does, step by step', () => {
    beginCall('a1', 'Claude Desktop');
    expect(useScene.getState()).toMatchObject({ shown: true });
    const stop = vi.fn();
    sceneNarrator.start({
      runId: 'r',
      by,
      asked: 'a party poster',
      say: 'Sure. I’ll set the type low.',
      steps: ['Warm light', 'Title', 'Date'],
      stop,
    });
    const states = () =>
      useScene.getState().turn?.steps.map((step) => step.state);
    expect(states()).toEqual(['working', 'pending', 'pending']);
    sceneNarrator.change('r', { tool: 'add_layer', did: 'Add Warm' });
    expect(states()).toEqual(['done', 'working', 'pending']);
    expect(useScene.getState().turn?.steps[0]?.tool).toBe('add_layer');
    sceneNarrator.change('r', { tool: 'add_layer' });
    sceneNarrator.change('r', { tool: 'add_layer' });
    // The last stays under way until the script ends.
    expect(states()).toEqual(['done', 'done', 'working']);
    useScene.getState().turn?.stop?.();
    expect(stop).toHaveBeenCalled();
    sceneNarrator.end('r', {});
    expect(states()).toEqual(['done', 'done', 'done']);
    expect(useScene.getState().turn).toMatchObject({
      asked: 'a party poster',
      say: 'Sure. I’ll set the type low.',
      changed: 3,
      stop: null,
    });
  });

  test('without a script’s words, its calls make the lines', () => {
    beginCall('a1', 'Claude Desktop');
    noteCall(call('list_photos'));
    noteCall(call('open_file'));
    noteCall(call('add_layer', { did: 'Add Text' }));
    // Inside a script, its narration counts the changes, not the log.
    noteCall(call('add_layer', { did: 'Add Text', run: 'r' }));
    expect(useScene.getState().turn?.steps).toEqual([
      { name: 'Opened a file', tool: 'open_file', state: 'done' },
      { name: 'Add Text', tool: 'add_layer', state: 'done' },
    ]);
    expect(useScene.getState().turn?.changed).toBe(1);
  });

  test('ends once the agent is quiet; what it changed directly is told', () => {
    usePhotoStore.setState({ order: ['p'], undoStack: { p: [] } });
    beginCall('a1', 'Claude Desktop');
    beginCall('a1', 'Claude Desktop');
    endCall();
    vi.advanceTimersByTime(5000);
    // One call is still under way.
    expect(useScene.getState().turn?.ended).toBe(false);
    noteCall(call('add_layer', { did: 'Add Blur' }));
    usePhotoStore.setState({
      undoStack: { p: [{} as never] },
    });
    endCall();
    vi.advanceTimersByTime(2400);
    expect(useScene.getState().turn?.ended).toBe(false);
    vi.advanceTimersByTime(200);
    // Made directly: the layer steps aside, the toast has Undo.
    expect(useScene.getState()).toMatchObject({
      shown: false,
      turn: { ended: true, changed: 1 },
    });
  });

  test('a new call after the turn starts another', () => {
    beginCall('a1', 'Claude Desktop');
    endCall();
    vi.advanceTimersByTime(3000);
    useScene.setState({ shown: false });
    beginCall('a1', 'Claude Desktop');
    expect(useScene.getState()).toMatchObject({
      shown: true,
      turn: { ended: false, steps: [], busy: 1 },
    });
  });
});

describe('an edit of an agent’s', () => {
  const empty = {
    steps: [],
    groups: {},
    selection: { kind: 'output' as const },
  };
  const entry = (id: string, label: string) => ({
    id,
    label,
    before: empty,
    after: empty,
    at: 0,
  });
  const labels = () =>
    usePhotoStore.getState().undoStack.p.map(({ label }) => label);

  test('is called what it did; a script’s several, how many and whose', () => {
    const mine = entry('mine', 'Add Blur');
    usePhotoStore.setState({ undoStack: { p: [mine] } });
    /** An edit goes in, or into the last one, as a script's do. */
    const edited = (id: string, label: string) => {
      const before = lastEdit('p');
      usePhotoStore.setState(({ undoStack }) => ({
        undoStack: {
          p:
            before?.id === id
              ? [...undoStack.p.slice(0, -1), { ...before }]
              : [...undoStack.p, entry(id, label)],
        },
      }));
      noteAgentEdit('p', 'Claude', before);
    };
    edited('run', 'Add Text');
    expect(labels()).toEqual(['Add Blur', 'Add Text']);
    edited('run', 'Add Shape');
    edited('run', 'Text settings');
    expect(labels()).toEqual(['Add Blur', '3 changes by Claude']);
    expect(lastEdit('p')?.note).toEqual({ by: 'Claude', edits: 3 });
    // Another is one again; nothing done leaves the last as it is.
    edited('other', 'Rotate left');
    noteAgentEdit('p', 'Claude', lastEdit('p'));
    expect(labels()).toEqual([
      'Add Blur',
      '3 changes by Claude',
      'Rotate left',
    ]);
  });
});
