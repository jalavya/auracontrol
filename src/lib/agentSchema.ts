import { z } from 'zod';

export const MAX_AGENT_SAY_LENGTH = 300;
export const MAX_AGENT_ACTIONS = 4;
export const MAX_AGENT_MESSAGE_LENGTH = 500;
export const MAX_CONTEXT_CARDS = 8;
export const MAX_CARD_SUMMARY_LENGTH = 200;
export const MAX_RECENT_TURNS = 6;
export const MAX_RECENT_TURN_LENGTH = 300;
export const MAX_CARD_TITLE_LENGTH = 120;
export const MAX_NOTE_BODY_LENGTH = 800;
export const MAX_CHECKLIST_ITEMS = 12;
export const MAX_CHECKLIST_ITEM_LENGTH = 160;
export const MIN_AGENT_STEPS = 3;
export const MAX_AGENT_STEPS = 8;
export const MAX_STEP_DETAIL_LENGTH = 600;
export const MIN_CARD_TIMER_SECONDS = 1;
export const MAX_CARD_TIMER_SECONDS = 86400;

export const AgentLangSchema = z.enum(['en', 'hi']);

export const SafeIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[a-zA-Z0-9_-]+$/, 'ID must use letters, numbers, hyphens, or underscores.');

export const AgentCardTypeSchema = z.enum(['steps', 'checklist', 'note', 'timer']);

export const AgentContextCardSchema = z
  .object({
    id: SafeIdSchema,
    type: AgentCardTypeSchema,
    title: z.string().trim().min(1).max(MAX_CARD_TITLE_LENGTH),
    summary: z.string().trim().max(MAX_CARD_SUMMARY_LENGTH),
  })
  .strict();

export const AgentTurnSchema = z
  .object({
    role: z.enum(['user', 'assistant']),
    text: z.string().trim().min(1).max(MAX_RECENT_TURN_LENGTH),
  })
  .strict();

export const AgentRequestSchema = z
  .object({
    message: z
      .string()
      .trim()
      .min(1, 'Message is required.')
      .max(MAX_AGENT_MESSAGE_LENGTH, `Message must be at most ${String(MAX_AGENT_MESSAGE_LENGTH)} characters.`),
    lang: AgentLangSchema,
    context: z
      .object({
        cards: z.array(AgentContextCardSchema).max(MAX_CONTEXT_CARDS),
        focusedId: SafeIdSchema.nullable(),
        recentTurns: z.array(AgentTurnSchema).max(MAX_RECENT_TURNS),
      })
      .strict(),
  })
  .strict();

export const AgentStepInputSchema = z
  .object({
    title: z.string().trim().min(2).max(MAX_CARD_TITLE_LENGTH),
    detail: z.string().trim().min(2).max(MAX_STEP_DETAIL_LENGTH),
    durationMin: z.number().int().min(1).max(1440).optional(),
  })
  .strict();

export const CreateStepsOpSchema = z
  .object({
    op: z.literal('create_steps'),
    title: z.string().trim().min(2).max(MAX_CARD_TITLE_LENGTH),
    steps: z.array(AgentStepInputSchema).min(MIN_AGENT_STEPS).max(MAX_AGENT_STEPS),
  })
  .strict();

export const CreateChecklistOpSchema = z
  .object({
    op: z.literal('create_checklist'),
    title: z.string().trim().min(2).max(MAX_CARD_TITLE_LENGTH),
    items: z
      .array(z.string().trim().min(1).max(MAX_CHECKLIST_ITEM_LENGTH))
      .min(1)
      .max(MAX_CHECKLIST_ITEMS),
  })
  .strict();

export const CreateNoteOpSchema = z
  .object({
    op: z.literal('create_note'),
    title: z.string().trim().min(2).max(MAX_CARD_TITLE_LENGTH),
    body: z.string().trim().min(1).max(MAX_NOTE_BODY_LENGTH),
  })
  .strict();

export const CreateTimerOpSchema = z
  .object({
    op: z.literal('create_timer'),
    title: z.string().trim().min(2).max(MAX_CARD_TITLE_LENGTH),
    seconds: z.number().int().min(MIN_CARD_TIMER_SECONDS).max(MAX_CARD_TIMER_SECONDS),
  })
  .strict();

export const FocusCardOpSchema = z
  .object({
    op: z.literal('focus_card'),
    id: SafeIdSchema,
  })
  .strict();

export const CloseCardOpSchema = z
  .object({
    op: z.literal('close_card'),
    id: SafeIdSchema,
  })
  .strict();

export const ReadCardOpSchema = z
  .object({
    op: z.literal('read_card'),
    id: SafeIdSchema,
  })
  .strict();

export const AgentOperationSchema = z.discriminatedUnion('op', [
  CreateStepsOpSchema,
  CreateChecklistOpSchema,
  CreateNoteOpSchema,
  CreateTimerOpSchema,
  FocusCardOpSchema,
  CloseCardOpSchema,
  ReadCardOpSchema,
]);

export const AgentResponseSchema = z
  .object({
    say: z.string().trim().min(1).max(MAX_AGENT_SAY_LENGTH),
    actions: z.array(AgentOperationSchema).max(MAX_AGENT_ACTIONS),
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

export type AgentLang = z.infer<typeof AgentLangSchema>;
export type AgentCardType = z.infer<typeof AgentCardTypeSchema>;
export type AgentContextCard = z.infer<typeof AgentContextCardSchema>;
export type AgentTurn = z.infer<typeof AgentTurnSchema>;
export type AgentRequest = z.infer<typeof AgentRequestSchema>;
export type AgentOperation = z.infer<typeof AgentOperationSchema>;
export type AgentResponse = z.infer<typeof AgentResponseSchema>;
export type HealthResponse = z.infer<typeof HealthResponseSchema>;
