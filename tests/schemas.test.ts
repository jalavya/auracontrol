import { describe, expect, it } from 'vitest';
import { SAMPLE_WORKSPACES } from '../src/lib/sampleWorkspaces';
import {
  AssistRequestSchema,
  AssistResponseSchema,
  HealthResponseSchema,
  IntentRequestSchema,
  IntentResponseSchema,
  MAX_ASSIST_QUESTION_LENGTH,
  MAX_INTENT_LENGTH,
  MAX_STEP_DETAIL_LENGTH,
  MAX_STEP_TITLE_LENGTH,
  MAX_STEPS_COUNT,
  MAX_TIMER_SECONDS,
  MAX_UNDO_STACK_SIZE,
  MIN_TIMER_SECONDS,
  PERSISTED_STATE_VERSION,
  PersistedWorkspaceStateSchema,
  StepSchema,
  TimerSecondsSchema,
  WorkspaceSchema,
} from '../src/lib/schemas';

describe('schemas', () => {
  it('validates all sample workspaces as valid Demo Mode workspaces', () => {
    expect(SAMPLE_WORKSPACES.length).toBe(3);
    for (const sample of SAMPLE_WORKSPACES) {
      const parsed = WorkspaceSchema.safeParse(sample);
      expect(parsed.success).toBe(true);
      expect(sample.isDemo).toBe(true);
    }
  });

  it('rejects unknown fields on StepSchema and WorkspaceSchema (.strict())', () => {
    const stepResult = StepSchema.safeParse({
      id: 'step-1',
      title: 'Boil water',
      detail: 'Heat water in a pot until simmering.',
      extraField: 'should-fail',
    });
    expect(stepResult.success).toBe(false);

    const sample = SAMPLE_WORKSPACES[0];
    expect(sample).toBeDefined();
    const workspaceResult = WorkspaceSchema.safeParse({
      ...sample,
      unexpected: true,
    });
    expect(workspaceResult.success).toBe(false);
  });

  it('enforces StepSchema title, detail, id, and duration bounds', () => {
    expect(
      StepSchema.safeParse({
        id: 'bad id with spaces',
        title: 'Valid title',
        detail: 'Valid step instructions.',
      }).success,
    ).toBe(false);

    expect(
      StepSchema.safeParse({
        id: 'step-1',
        title: 'A',
        detail: 'Valid step instructions.',
      }).success,
    ).toBe(false);

    expect(
      StepSchema.safeParse({
        id: 'step-1',
        title: 'x'.repeat(MAX_STEP_TITLE_LENGTH + 1),
        detail: 'Valid step instructions.',
      }).success,
    ).toBe(false);

    expect(
      StepSchema.safeParse({
        id: 'step-1',
        title: 'Valid title',
        detail: 'y'.repeat(MAX_STEP_DETAIL_LENGTH + 1),
      }).success,
    ).toBe(false);

    expect(
      StepSchema.safeParse({
        id: 'step-1',
        title: 'Valid title',
        detail: 'Valid step instructions.',
        durationSeconds: MAX_TIMER_SECONDS + 1,
      }).success,
    ).toBe(false);
  });

  it('enforces MAX_STEPS_COUNT on WorkspaceSchema', () => {
    const steps = Array.from({ length: MAX_STEPS_COUNT + 1 }, (_, i) => ({
      id: `step-${String(i + 1)}`,
      title: `Step ${String(i + 1)}`,
      detail: 'Detailed instruction for this step.',
    }));
    const result = WorkspaceSchema.safeParse({
      id: 'too-many',
      title: 'Too many steps',
      goal: 'Test step ceiling enforcement.',
      category: 'custom',
      isDemo: false,
      steps,
    });
    expect(result.success).toBe(false);
  });

  it('validates IntentRequestSchema and IntentResponseSchema strictly', () => {
    expect(
      IntentRequestSchema.safeParse({
        goal: 'Make pour-over coffee in 5 minutes',
        stepCount: 5,
        language: 'en',
        context: 'Single cup ceramic dripper',
      }).success,
    ).toBe(true);

    expect(
      IntentRequestSchema.safeParse({
        goal: 'hi',
        stepCount: 5,
        language: 'en',
      }).success,
    ).toBe(false);

    expect(
      IntentRequestSchema.safeParse({
        goal: 'Valid goal',
        stepCount: 2,
        language: 'en',
      }).success,
    ).toBe(false);

    expect(
      IntentRequestSchema.safeParse({
        goal: 'a'.repeat(MAX_INTENT_LENGTH + 1),
        stepCount: 5,
        language: 'en',
      }).success,
    ).toBe(false);

    expect(
      IntentRequestSchema.safeParse({
        goal: 'Valid intent',
        stepCount: 5,
        language: 'en',
        extra: 123,
      }).success,
    ).toBe(false);

    expect(
      IntentResponseSchema.safeParse({
        title: 'Pour-Over Coffee',
        goal: 'Brew pour-over coffee cleanly',
        category: 'cooking',
        language: 'en',
        steps: [
          { id: 's-1', title: 'Boil water', detail: 'Heat filtered water to 93C.' },
          { id: 's-2', title: 'Rinse filter', detail: 'Wet paper filter in dripper.' },
          { id: 's-3', title: 'Bloom and pour', detail: 'Pour slowly in spirals.' },
        ],
      }).success,
    ).toBe(true);
  });

  it('validates AssistRequestSchema, AssistResponseSchema, and HealthResponseSchema strictly', () => {
    expect(
      AssistRequestSchema.safeParse({
        mode: 'explain',
        workspaceTitle: 'Pasta Night',
        stepId: 'cook-1',
        stepTitle: 'Boil water',
        stepDetail: 'Bring salted water to a rolling boil.',
        language: 'en',
        question: 'How much salt?',
      }).success,
    ).toBe(true);

    expect(
      AssistRequestSchema.safeParse({
        mode: 'invalid-mode',
        workspaceTitle: 'Pasta Night',
        stepId: 'cook-1',
        stepTitle: 'Boil water',
        stepDetail: 'Bring salted water to a rolling boil.',
      }).success,
    ).toBe(false);

    expect(
      AssistRequestSchema.safeParse({
        mode: 'clarify',
        workspaceTitle: 'Pasta Night',
        stepId: 'cook-1',
        stepTitle: 'Boil water',
        stepDetail: 'Bring salted water to a rolling boil.',
        question: 'q'.repeat(MAX_ASSIST_QUESTION_LENGTH + 1),
      }).success,
    ).toBe(false);

    expect(
      AssistResponseSchema.safeParse({
        title: 'Step Explanation',
        answer: 'Salting the water seasons the pasta from within.',
        keyPoints: ['Use 1 tablespoon per pot', 'Wait for a rolling boil'],
      }).success,
    ).toBe(true);

    expect(
      HealthResponseSchema.safeParse({
        ok: true,
        geminiConfigured: false,
        modelConfigured: true,
        appOriginConfigured: false,
      }).success,
    ).toBe(true);
  });

  it('validates TimerSecondsSchema bounds', () => {
    expect(TimerSecondsSchema.safeParse(MIN_TIMER_SECONDS).success).toBe(true);
    expect(TimerSecondsSchema.safeParse(MAX_TIMER_SECONDS).success).toBe(true);
    expect(TimerSecondsSchema.safeParse(MIN_TIMER_SECONDS - 1).success).toBe(false);
    expect(TimerSecondsSchema.safeParse(MAX_TIMER_SECONDS + 1).success).toBe(false);
    expect(TimerSecondsSchema.safeParse(10.5).success).toBe(false);
  });

  it('rejects invalid version and oversized undoStack on PersistedWorkspaceStateSchema', () => {
    const oversizedUndo = Array.from({ length: MAX_UNDO_STACK_SIZE + 1 }, (_, i) => ({
      kind: 'EDIT_STEP' as const,
      stepId: 'cook-1',
      field: 'title' as const,
      previousValue: `Title ${String(i)}`,
    }));

    const result = PersistedWorkspaceStateSchema.safeParse({
      version: PERSISTED_STATE_VERSION + 1,
      hasConsented: true,
      workspace: SAMPLE_WORKSPACES[0] ?? null,
      activeStepIndex: 0,
      completedStepIds: [],
      edits: {},
      undoStack: oversizedUndo,
      locked: false,
      inputMode: 'touch',
      preferences: {
        theme: 'system',
        highContrast: false,
        textSize: 'standard',
        reducedMotion: false,
        singleKeyShortcuts: true,
      },
    });
    expect(result.success).toBe(false);
  });
});
