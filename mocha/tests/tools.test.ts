import { describe, expect, it } from 'vitest';

import type { MovementEvent } from '@/lib/types';
import { createQuestEngine, type QuestEngine } from '@/server/quest/engine';
import {
  buildQuestToolDefinitions,
  executeQuestTool,
  isQuestToolName,
  QUEST_TOOL_NAMES,
} from '@/server/quest/tools';

function movement(seq: number, ts: number): MovementEvent {
  return {
    type: 'movement',
    seq,
    mode: 'tilt',
    ts,
    inputSource: 'live',
    meta: { tiltDeg: 32, durationMs: 1500 },
  };
}

function setup() {
  const engines = new Map<string, QuestEngine>();
  engines.set('s1', createQuestEngine({ sessionId: 's1' }));
  const deps = { getEngine: (id: string) => engines.get(id) };
  return { engines, deps, engine: engines.get('s1')! };
}

describe('tool definitions', () => {
  it('builds four REST tools pointed at /api/tools/quest with the session baked in', () => {
    const tools = buildQuestToolDefinitions('https://demo.example.com/', 'sess-123');
    expect(tools).toHaveLength(4);
    expect(tools.map((t) => t.function.name)).toEqual([...QUEST_TOOL_NAMES]);
    for (const tool of tools) {
      expect(tool.type).toBe('function');
      expect(tool.function.parameters.type).toBe('object');
      expect(tool.server.method).toBe('POST');
      expect(tool.server.url).toBe('https://demo.example.com/api/tools/quest');
      expect(tool.server.body).toEqual({
        session_id: 'sess-123',
        tool: tool.function.name,
      });
      expect(tool.execution.mode).toBe('sync');
      expect(tool.function.description.length).toBeGreaterThan(20);
    }
  });

  it('isQuestToolName guards the union', () => {
    expect(isQuestToolName('pause_quest')).toBe(true);
    expect(isQuestToolName('get_quest_state')).toBe(true);
    expect(isQuestToolName('delete_everything')).toBe(false);
    expect(isQuestToolName(42)).toBe(false);
  });
});

describe('pause_quest', () => {
  it('pauses an active quest and reports the fresh state', () => {
    const { engine, deps } = setup();
    engine.start();
    const result = executeQuestTool('pause_quest', 's1', deps);
    expect(result?.ok).toBe(true);
    expect(result?.state.state).toBe('paused');
    expect(engine.getState().state).toBe('paused');
  });

  it('is idempotent — pausing twice still succeeds with a note', () => {
    const { engine, deps } = setup();
    engine.start();
    executeQuestTool('pause_quest', 's1', deps);
    const again = executeQuestTool('pause_quest', 's1', deps);
    expect(again?.ok).toBe(true);
    expect(again?.reason).toBe('already paused');
    expect(again?.state.state).toBe('paused');
  });

  it('reports failure from idle (nothing to pause)', () => {
    const { deps } = setup();
    const result = executeQuestTool('pause_quest', 's1', deps);
    expect(result?.ok).toBe(false);
    expect(result?.reason).toContain('illegal transition');
    expect(result?.state.state).toBe('idle');
  });
});

describe('resume_quest', () => {
  it('resumes a paused quest', () => {
    const { engine, deps } = setup();
    engine.start();
    engine.pause();
    const result = executeQuestTool('resume_quest', 's1', deps);
    expect(result?.ok).toBe(true);
    expect(result?.state.state).toBe('active');
  });

  it('is idempotent on an already-active quest', () => {
    const { engine, deps } = setup();
    engine.start();
    const result = executeQuestTool('resume_quest', 's1', deps);
    expect(result?.ok).toBe(true);
    expect(result?.reason).toBe('already active');
  });
});

describe('end_quest', () => {
  it('ends an active quest', () => {
    const { engine, deps } = setup();
    engine.start();
    const result = executeQuestTool('end_quest', 's1', deps);
    expect(result?.ok).toBe(true);
    expect(result?.state.state).toBe('stopped');
  });

  it('is idempotent on stopped and completed quests', () => {
    const { engine, deps } = setup();
    engine.start();
    engine.end();
    const stopped = executeQuestTool('end_quest', 's1', deps);
    expect(stopped?.ok).toBe(true);
    expect(stopped?.reason).toBe('already stopped');

    const { engine: engine2, deps: deps2 } = setup();
    engine2.start();
    engine2.countMovement(movement(1, 10_000));
    engine2.countMovement(movement(2, 20_000));
    engine2.countMovement(movement(3, 30_000));
    const completed = executeQuestTool('end_quest', 's1', deps2);
    expect(completed?.ok).toBe(true);
    expect(completed?.reason).toBe('already completed');
  });
});

describe('get_quest_state', () => {
  it('returns live numbers from the engine, never cached ones', () => {
    const { engine, deps } = setup();
    engine.start();
    engine.countMovement(movement(1, 10_000));

    const first = executeQuestTool('get_quest_state', 's1', deps);
    expect(first?.ok).toBe(true);
    expect(first?.state).toEqual({
      state: 'active',
      progress: 1,
      target: 3,
      remaining: 2,
      inputSource: 'live',
      audioPath: 'web',
    });

    engine.countMovement(movement(2, 20_000));
    const second = executeQuestTool('get_quest_state', 's1', deps);
    expect(second?.state.progress).toBe(2);
    expect(second?.state.remaining).toBe(1);
  });

  it('does not change any state', () => {
    const { engine, deps } = setup();
    engine.start();
    const before = engine.getState();
    executeQuestTool('get_quest_state', 's1', deps);
    expect(engine.getState()).toEqual(before);
  });
});

describe('unknown session', () => {
  it('returns null so the route can 404', () => {
    const { deps } = setup();
    expect(executeQuestTool('pause_quest', 'nope', deps)).toBeNull();
    expect(executeQuestTool('get_quest_state', 'nope', deps)).toBeNull();
  });
});
