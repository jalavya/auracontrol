import { z } from 'zod';
import {
  AgentLangSchema,
  AgentTurnSchema,
  MAX_CARD_TITLE_LENGTH,
  MAX_CARD_TIMER_SECONDS,
  MAX_CHECKLIST_ITEMS,
  MAX_CHECKLIST_ITEM_LENGTH,
  MAX_NOTE_BODY_LENGTH,
  MAX_RECENT_TURNS,
  MAX_STEP_DETAIL_LENGTH,
  MIN_CARD_TIMER_SECONDS,
  SafeIdSchema,
} from './agentSchema';

export const MAX_OPEN_CARDS = 8;
export const MAX_UNDO_STACK_SIZE = 50;
export const PERSISTED_STATE_VERSION = 2;

export const CardLayoutSchema = z
  .object({
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
    z: z.number().int().min(1).max(10000),
    collapsed: z.boolean(),
    pinned: z.boolean(),
  })
  .strict();

export const CardStepItemSchema = z
  .object({
    id: SafeIdSchema,
    title: z.string().trim().min(1).max(MAX_CARD_TITLE_LENGTH),
    detail: z.string().trim().min(1).max(MAX_STEP_DETAIL_LENGTH),
    durationMin: z.number().int().min(1).max(1440).optional(),
    done: z.boolean(),
  })
  .strict();

export const ChecklistItemSchema = z
  .object({
    id: SafeIdSchema,
    text: z.string().trim().min(1).max(MAX_CHECKLIST_ITEM_LENGTH),
    done: z.boolean(),
  })
  .strict();

export const StepsCardSchema = z
  .object({
    id: SafeIdSchema,
    type: z.literal('steps'),
    title: z.string().trim().min(1).max(MAX_CARD_TITLE_LENGTH),
    isDemo: z.boolean().optional(),
    layout: CardLayoutSchema,
    content: z
      .object({
        steps: z.array(CardStepItemSchema).min(1).max(12),
        activeStepIndex: z.number().int().min(0).max(11),
      })
      .strict(),
  })
  .strict();

export const ChecklistCardSchema = z
  .object({
    id: SafeIdSchema,
    type: z.literal('checklist'),
    title: z.string().trim().min(1).max(MAX_CARD_TITLE_LENGTH),
    isDemo: z.boolean().optional(),
    layout: CardLayoutSchema,
    content: z
      .object({
        items: z.array(ChecklistItemSchema).min(1).max(MAX_CHECKLIST_ITEMS),
      })
      .strict(),
  })
  .strict();

export const NoteCardSchema = z
  .object({
    id: SafeIdSchema,
    type: z.literal('note'),
    title: z.string().trim().min(1).max(MAX_CARD_TITLE_LENGTH),
    isDemo: z.boolean().optional(),
    layout: CardLayoutSchema,
    content: z
      .object({
        body: z.string().trim().min(1).max(MAX_NOTE_BODY_LENGTH),
      })
      .strict(),
  })
  .strict();

export const TimerCardSchema = z
  .object({
    id: SafeIdSchema,
    type: z.literal('timer'),
    title: z.string().trim().min(1).max(MAX_CARD_TITLE_LENGTH),
    isDemo: z.boolean().optional(),
    layout: CardLayoutSchema,
    content: z
      .object({
        totalSeconds: z.number().int().min(MIN_CARD_TIMER_SECONDS).max(MAX_CARD_TIMER_SECONDS),
        remainingSeconds: z.number().int().min(0).max(MAX_CARD_TIMER_SECONDS),
        running: z.boolean(),
        endAtMs: z.number().int().nullable(),
      })
      .strict(),
  })
  .strict();

export const CardSchema = z.discriminatedUnion('type', [
  StepsCardSchema,
  ChecklistCardSchema,
  NoteCardSchema,
  TimerCardSchema,
]);

export const ThemePreferenceSchema = z.enum(['light', 'dark', 'system']);
export const TextSizePreferenceSchema = z.enum(['standard', 'large', 'xlarge']);

export const PreferencesSchema = z
  .object({
    theme: ThemePreferenceSchema,
    highContrast: z.boolean(),
    textSize: TextSizePreferenceSchema,
    reducedMotion: z.boolean(),
    singleKeyShortcuts: z.boolean(),
    showHandLines: z.boolean(),
  })
  .strict();

export const UndoSnapshotSchema = z
  .object({
    cards: z.array(CardSchema).max(MAX_OPEN_CARDS),
    focusedCardId: SafeIdSchema.nullable(),
  })
  .strict();

export const PersistedWorkspaceStateSchema = z
  .object({
    version: z.literal(PERSISTED_STATE_VERSION),
    hasConsented: z.boolean(),
    cards: z.array(CardSchema).max(MAX_OPEN_CARDS),
    focusedCardId: SafeIdSchema.nullable(),
    undoStack: z.array(UndoSnapshotSchema).max(MAX_UNDO_STACK_SIZE),
    locked: z.boolean(),
    language: AgentLangSchema,
    preferences: PreferencesSchema,
    recentTurns: z.array(AgentTurnSchema).max(MAX_RECENT_TURNS),
  })
  .strict();

export type CardLayout = z.infer<typeof CardLayoutSchema>;
export type CardStepItem = z.infer<typeof CardStepItemSchema>;
export type ChecklistItem = z.infer<typeof ChecklistItemSchema>;
export type StepsCard = z.infer<typeof StepsCardSchema>;
export type ChecklistCard = z.infer<typeof ChecklistCardSchema>;
export type NoteCard = z.infer<typeof NoteCardSchema>;
export type TimerCard = z.infer<typeof TimerCardSchema>;
export type Card = z.infer<typeof CardSchema>;
export type ThemePreference = z.infer<typeof ThemePreferenceSchema>;
export type TextSizePreference = z.infer<typeof TextSizePreferenceSchema>;
export type Preferences = z.infer<typeof PreferencesSchema>;
export type UndoSnapshot = z.infer<typeof UndoSnapshotSchema>;
export type PersistedWorkspaceState = z.infer<typeof PersistedWorkspaceStateSchema>;
