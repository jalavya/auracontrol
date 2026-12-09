import { describe, expect, it } from 'vitest';
import {
  AgentRequestSchema,
  AgentResponseSchema,
  HealthResponseSchema,
  MAX_AGENT_ACTIONS,
  MAX_AGENT_MESSAGE_LENGTH,
  MAX_AGENT_SAY_LENGTH,
  MAX_CARD_SUMMARY_LENGTH,
  MAX_NOTE_BODY_LENGTH,
} from '../src/lib/agentSchema';
import { DEMO_SCENARIOS, matchDemoResponse } from '../src/lib/sampleWorkspaces';
import {
  CardSchema,
  MAX_OPEN_CARDS,
  PERSISTED_STATE_VERSION,
  PersistedWorkspaceStateSchema,
} from '../src/lib/schemas';

describe('schemas and agentSchema', () => {
  it('validates all Demo Mode canned agent responses', () => {
    expect(DEMO_SCENARIOS).toHaveLength(3);
    for (const scenario of DEMO_SCENARIOS) {
      expect(AgentResponseSchema.safeParse(scenario.response).success).toBe(true);
    }
  });

  it('rejects unknown operations, > 4 actions, oversized fields, and extra keys on agentSchema', () => {
    // Unknown operation
    expect(
      AgentResponseSchema.safeParse({
        say: 'Okay',
        actions: [{ op: 'delete_everything' }],
      }).success,
    ).toBe(false);

    // More than 4 actions
    expect(
      AgentResponseSchema.safeParse({
        say: 'Created 5 notes.',
        actions: Array.from({ length: MAX_AGENT_ACTIONS + 1 }, (_, i) => ({
          op: 'create_note',
          title: `Note ${String(i + 1)}`,
          body: 'Note body text.',
        })),
      }).success,
    ).toBe(false);

    // Oversized say (> 300)
    expect(
      AgentResponseSchema.safeParse({
        say: 'x'.repeat(MAX_AGENT_SAY_LENGTH + 1),
        actions: [],
      }).success,
    ).toBe(false);

    // Oversized note body (> 800)
    expect(
      AgentResponseSchema.safeParse({
        say: 'Note created.',
        actions: [{ op: 'create_note', title: 'Big note', body: 'y'.repeat(MAX_NOTE_BODY_LENGTH + 1) }],
      }).success,
    ).toBe(false);

    // Extra keys on AgentResponse (.strict())
    expect(
      AgentResponseSchema.safeParse({
        say: 'Done',
        actions: [],
        unexpected: true,
      }).success,
    ).toBe(false);

    // Extra keys on operation (.strict())
    expect(
      AgentResponseSchema.safeParse({
        say: 'Timer set',
        actions: [{ op: 'create_timer', title: 'Tea', seconds: 120, extra: 'bad' }],
      }).success,
    ).toBe(false);
  });

  it('validates AgentRequestSchema bounds strictly', () => {
    expect(
      AgentRequestSchema.safeParse({
        message: 'Help me boil pasta',
        lang: 'en',
        context: {
          cards: [{ id: 'c-1', type: 'note', title: 'Kitchen', summary: 'Salt water' }],
          focusedId: 'c-1',
          recentTurns: [{ role: 'user', text: 'Hi' }],
        },
      }).success,
    ).toBe(true);

    // Oversized message
    expect(
      AgentRequestSchema.safeParse({
        message: 'a'.repeat(MAX_AGENT_MESSAGE_LENGTH + 1),
        lang: 'en',
        context: { cards: [], focusedId: null, recentTurns: [] },
      }).success,
    ).toBe(false);

    // Oversized card summary
    expect(
      AgentRequestSchema.safeParse({
        message: 'Check summary',
        lang: 'hi',
        context: {
          cards: [
            {
              id: 'c-1',
              type: 'note',
              title: 'Note',
              summary: 's'.repeat(MAX_CARD_SUMMARY_LENGTH + 1),
            },
          ],
          focusedId: null,
          recentTurns: [],
        },
      }).success,
    ).toBe(false);
  });

  it('validates CardSchema variants and HealthResponseSchema', () => {
    expect(
      CardSchema.safeParse({
        id: 'timer-1',
        type: 'timer',
        title: 'Tea Timer',
        layout: { x: 0.1, y: 0.2, z: 1, collapsed: false, pinned: false },
        content: { totalSeconds: 180, remainingSeconds: 180, running: false, endAtMs: null },
      }).success,
    ).toBe(true);

    expect(
      HealthResponseSchema.safeParse({
        ok: true,
        geminiConfigured: true,
        modelConfigured: true,
        appOriginConfigured: false,
      }).success,
    ).toBe(true);
  });

  it('enforces version 2 and max 8 open cards on PersistedWorkspaceStateSchema', () => {
    const nineCards = Array.from({ length: MAX_OPEN_CARDS + 1 }, (_, i) => ({
      id: `note-${String(i + 1)}`,
      type: 'note' as const,
      title: `Note ${String(i + 1)}`,
      layout: { x: 0.1, y: 0.2, z: i + 1, collapsed: false, pinned: false },
      content: { body: 'Body' },
    }));

    expect(
      PersistedWorkspaceStateSchema.safeParse({
        version: PERSISTED_STATE_VERSION,
        hasConsented: true,
        cards: nineCards,
        focusedCardId: null,
        undoStack: [],
        locked: false,
        language: 'en',
        preferences: {
          theme: 'system',
          highContrast: false,
          textSize: 'standard',
          reducedMotion: false,
          singleKeyShortcuts: true,
          showHandLines: true,
        },
        recentTurns: [],
      }).success,
    ).toBe(false);

    // Rejects version 1
    expect(
      PersistedWorkspaceStateSchema.safeParse({
        version: 1,
        hasConsented: true,
        cards: [],
        focusedCardId: null,
        undoStack: [],
        locked: false,
        language: 'en',
        preferences: {
          theme: 'system',
          highContrast: false,
          textSize: 'standard',
          reducedMotion: false,
          singleKeyShortcuts: true,
          showHandLines: true,
        },
        recentTurns: [],
      }).success,
    ).toBe(false);
  });

  it('matches Demo Mode scenarios by keyword and falls back to structured note & checklist', () => {
    expect(matchDemoResponse('help me study for my exam').say).toMatch(/Active Recall/i);
    expect(matchDemoResponse('fix a leaking sink faucet').say).toMatch(/faucet/i);
    expect(matchDemoResponse('cook garlic pasta recipe').say).toMatch(/Garlic-Herb Pasta/i);

    const generic = matchDemoResponse('organize my garage toolbox');
    expect(AgentResponseSchema.safeParse(generic).success).toBe(true);
    expect(generic.actions).toHaveLength(2);
    expect(generic.actions[0]?.op).toBe('create_note');
  });
});
