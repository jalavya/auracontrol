import { z } from 'zod';

export const MAX_ID_LENGTH = 64;
export const MIN_STEP_TITLE_LENGTH = 2;
export const MAX_STEP_TITLE_LENGTH = 120;
export const MIN_STEP_DETAIL_LENGTH = 4;
export const MAX_STEP_DETAIL_LENGTH = 1200;
export const MIN_WORKSPACE_TITLE_LENGTH = 2;
export const MAX_WORKSPACE_TITLE_LENGTH = 120;
export const MIN_INTENT_LENGTH = 3;
export const MAX_INTENT_LENGTH = 500;
export const MAX_ASSIST_QUESTION_LENGTH = 300;
export const MAX_STEPS_COUNT = 24;
export const MIN_GENERATED_STEPS = 3;
export const MAX_GENERATED_STEPS = 8;
export const MIN_TIMER_SECONDS = 5;
export const MAX_TIMER_SECONDS = 3600;
export const MAX_UNDO_STACK_SIZE = 50;
export const PERSISTED_STATE_VERSION = 1;

export const StepIdSchema = z
  .string()
  .trim()
  .min(1, 'Step ID is required.')
  .max(MAX_ID_LENGTH, `Step ID must be at most ${String(MAX_ID_LENGTH)} characters.`)
  .regex(/^[a-zA-Z0-9_-]+$/, 'Step ID may only contain letters, numbers, hyphens, and underscores.');

export const StepTitleSchema = z
  .string()
  .trim()
  .min(MIN_STEP_TITLE_LENGTH, `Step title must be at least ${String(MIN_STEP_TITLE_LENGTH)} characters.`)
  .max(MAX_STEP_TITLE_LENGTH, `Step title must be at most ${String(MAX_STEP_TITLE_LENGTH)} characters.`);

export const StepDetailSchema = z
  .string()
  .trim()
  .min(MIN_STEP_DETAIL_LENGTH, `Step detail must be at least ${String(MIN_STEP_DETAIL_LENGTH)} characters.`)
  .max(MAX_STEP_DETAIL_LENGTH, `Step detail must be at most ${String(MAX_STEP_DETAIL_LENGTH)} characters.`);

export const StepDurationSchema = z
  .number()
  .int('Duration must be a whole number of seconds.')
  .min(0, 'Duration cannot be negative.')
  .max(MAX_TIMER_SECONDS, `Duration cannot exceed ${String(MAX_TIMER_SECONDS)} seconds.`);

export const StepSchema = z
  .object({
    id: StepIdSchema,
    title: StepTitleSchema,
    detail: StepDetailSchema,
    durationSeconds: StepDurationSchema.optional(),
  })
  .strict();

export const WorkspaceCategorySchema = z.enum(['cooking', 'study', 'repair', 'custom']);
export const LanguageSchema = z.enum(['en', 'hi']);

export const WorkspaceSchema = z
  .object({
    id: StepIdSchema,
    title: z
      .string()
      .trim()
      .min(MIN_WORKSPACE_TITLE_LENGTH, `Workspace title must be at least ${String(MIN_WORKSPACE_TITLE_LENGTH)} characters.`)
      .max(MAX_WORKSPACE_TITLE_LENGTH, `Workspace title must be at most ${String(MAX_WORKSPACE_TITLE_LENGTH)} characters.`),
    goal: z
      .string()
      .trim()
      .min(MIN_INTENT_LENGTH, `Goal must be at least ${String(MIN_INTENT_LENGTH)} characters.`)
      .max(MAX_INTENT_LENGTH, `Goal must be at most ${String(MAX_INTENT_LENGTH)} characters.`),
    category: WorkspaceCategorySchema,
    language: LanguageSchema.optional(),
    isDemo: z.boolean(),
    steps: z
      .array(StepSchema)
      .min(1, 'A workspace must include at least one step.')
      .max(MAX_STEPS_COUNT, `A workspace cannot exceed ${String(MAX_STEPS_COUNT)} steps.`),
  })
  .strict();

export const IntentRequestSchema = z
  .object({
    goal: z
      .string()
      .trim()
      .min(MIN_INTENT_LENGTH, `Goal must be at least ${String(MIN_INTENT_LENGTH)} characters.`)
      .max(MAX_INTENT_LENGTH, `Goal must be at most ${String(MAX_INTENT_LENGTH)} characters.`),
    stepCount: z
      .number()
      .int('Step count must be a whole number.')
      .min(MIN_GENERATED_STEPS, `Step count must be at least ${String(MIN_GENERATED_STEPS)}.`)
      .max(MAX_GENERATED_STEPS, `Step count must be at most ${String(MAX_GENERATED_STEPS)}.`),
    language: LanguageSchema,
    context: z
      .string()
      .trim()
      .min(1)
      .max(MAX_INTENT_LENGTH, `Context must be at most ${String(MAX_INTENT_LENGTH)} characters.`)
      .optional(),
  })
  .strict();

export const IntentResponseSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(MIN_WORKSPACE_TITLE_LENGTH)
      .max(MAX_WORKSPACE_TITLE_LENGTH),
    goal: z
      .string()
      .trim()
      .min(MIN_INTENT_LENGTH)
      .max(MAX_INTENT_LENGTH),
    category: WorkspaceCategorySchema,
    language: LanguageSchema,
    steps: z
      .array(StepSchema)
      .min(MIN_GENERATED_STEPS)
      .max(MAX_GENERATED_STEPS),
  })
  .strict();

export const AssistModeSchema = z.enum(['explain', 'summarize', 'clarify']);

export const AssistRequestSchema = z
  .object({
    mode: AssistModeSchema,
    workspaceTitle: z
      .string()
      .trim()
      .min(MIN_WORKSPACE_TITLE_LENGTH)
      .max(MAX_WORKSPACE_TITLE_LENGTH),
    stepId: StepIdSchema,
    stepTitle: StepTitleSchema,
    stepDetail: StepDetailSchema,
    language: LanguageSchema.optional(),
    question: z
      .string()
      .trim()
      .min(1)
      .max(MAX_ASSIST_QUESTION_LENGTH, `Question must be at most ${String(MAX_ASSIST_QUESTION_LENGTH)} characters.`)
      .optional(),
  })
  .strict();

export const AssistResponseSchema = z
  .object({
    title: z.string().trim().min(2).max(160),
    answer: z.string().trim().min(4).max(2000),
    keyPoints: z.array(z.string().trim().min(2).max(240)).min(1).max(5),
  })
  .strict();

export const HealthResponseSchema = z
  .object({
    ok: z.boolean(),
    geminiConfigured: z.boolean(),
    modelConfigured: z.boolean(),
    appOriginConfigured: z.boolean(),
  })
  .strict();

export const ThemePreferenceSchema = z.enum(['light', 'dark', 'system']);
export const TextSizePreferenceSchema = z.enum(['standard', 'large', 'xlarge']);

export const PreferencesSchema = z
  .object({
    theme: ThemePreferenceSchema,
    highContrast: z.boolean(),
    textSize: TextSizePreferenceSchema,
    reducedMotion: z.boolean(),
    singleKeyShortcuts: z.boolean(),
  })
  .strict();

export const InputModeSchema = z.enum(['touch', 'keyboard', 'voice']);

export const StepEditEntrySchema = z
  .object({
    title: StepTitleSchema.optional(),
    detail: StepDetailSchema.optional(),
  })
  .strict();

export const StepEditsMapSchema = z.record(StepIdSchema, StepEditEntrySchema);

export const DoneUndoEntrySchema = z
  .object({
    kind: z.literal('DONE'),
    stepId: StepIdSchema,
    previousCompletedIds: z.array(StepIdSchema).max(MAX_STEPS_COUNT),
    previousActiveIndex: z.number().int().min(0).max(MAX_STEPS_COUNT - 1),
  })
  .strict();

export const EditUndoEntrySchema = z
  .object({
    kind: z.literal('EDIT_STEP'),
    stepId: StepIdSchema,
    field: z.enum(['title', 'detail']),
    previousValue: z.string().max(MAX_STEP_DETAIL_LENGTH),
  })
  .strict();

export const UndoEntrySchema = z.discriminatedUnion('kind', [
  DoneUndoEntrySchema,
  EditUndoEntrySchema,
]);

export const TimerSecondsSchema = z
  .number()
  .int('Timer seconds must be a whole integer.')
  .min(MIN_TIMER_SECONDS, `Timer must be at least ${String(MIN_TIMER_SECONDS)} seconds.`)
  .max(MAX_TIMER_SECONDS, `Timer cannot exceed ${String(MAX_TIMER_SECONDS)} seconds.`);

export const PersistedWorkspaceStateSchema = z
  .object({
    version: z.literal(PERSISTED_STATE_VERSION),
    hasConsented: z.boolean(),
    workspace: WorkspaceSchema.nullable(),
    activeStepIndex: z.number().int().min(0).max(MAX_STEPS_COUNT - 1),
    completedStepIds: z.array(StepIdSchema).max(MAX_STEPS_COUNT),
    edits: StepEditsMapSchema,
    undoStack: z.array(UndoEntrySchema).max(MAX_UNDO_STACK_SIZE),
    locked: z.boolean(),
    inputMode: InputModeSchema,
    preferences: PreferencesSchema,
  })
  .strict();

export type Step = z.infer<typeof StepSchema>;
export type WorkspaceCategory = z.infer<typeof WorkspaceCategorySchema>;
export type LanguageCode = z.infer<typeof LanguageSchema>;
export type Workspace = z.infer<typeof WorkspaceSchema>;
export type IntentRequest = z.infer<typeof IntentRequestSchema>;
export type IntentResponse = z.infer<typeof IntentResponseSchema>;
export type AssistMode = z.infer<typeof AssistModeSchema>;
export type AssistRequest = z.infer<typeof AssistRequestSchema>;
export type AssistResponse = z.infer<typeof AssistResponseSchema>;
export type HealthResponse = z.infer<typeof HealthResponseSchema>;
export type ThemePreference = z.infer<typeof ThemePreferenceSchema>;
export type TextSizePreference = z.infer<typeof TextSizePreferenceSchema>;
export type Preferences = z.infer<typeof PreferencesSchema>;
export type InputMode = z.infer<typeof InputModeSchema>;
export type StepEditEntry = z.infer<typeof StepEditEntrySchema>;
export type StepEditsMap = z.infer<typeof StepEditsMapSchema>;
export type UndoEntry = z.infer<typeof UndoEntrySchema>;
export type PersistedWorkspaceState = z.infer<typeof PersistedWorkspaceStateSchema>;
