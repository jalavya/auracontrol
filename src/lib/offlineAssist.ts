import type { AskAiMode } from './actions';
import type { Step, StepEditsMap } from './schemas';

export interface EffectiveStep extends Step {
  isEdited: boolean;
}

export function resolveEffectiveStep(step: Step, edits: StepEditsMap): EffectiveStep {
  const stepEdits = edits[step.id];
  if (!stepEdits) {
    return { ...step, isEdited: false };
  }
  const title = stepEdits.title ?? step.title;
  const detail = stepEdits.detail ?? step.detail;
  const isEdited = title !== step.title || detail !== step.detail;
  return {
    ...step,
    title,
    detail,
    isEdited,
  };
}

export function formatDurationLabel(seconds: number | undefined): string {
  if (seconds === undefined || seconds <= 0) {
    return 'Self-paced';
  }
  const mins = Math.floor(seconds / 60);
  const rem = seconds % 60;
  if (mins === 0) {
    return `${String(rem)}s`;
  }
  if (rem === 0) {
    return `${String(mins)}m`;
  }
  return `${String(mins)}m ${String(rem)}s`;
}

export interface StepAssistReply {
  mode: AskAiMode;
  stepId: string;
  title: string;
  body: string;
  keyPoints?: string[];
  isDemoOffline: boolean;
}

export type OfflineAssistReply = StepAssistReply;

export function buildOfflineAssistReply(
  mode: AskAiMode,
  step: EffectiveStep,
  workspaceTitle: string,
): StepAssistReply {
  const durationHint = formatDurationLabel(step.durationSeconds);

  if (mode === 'summarize') {
    return {
      mode,
      stepId: step.id,
      title: `Summary — ${step.title}`,
      body: `Offline Step Helper (Demo): Focus on "${step.title}" (${durationHint}) in ${workspaceTitle}. Core action: ${step.detail}`,
      isDemoOffline: true,
    };
  }

  if (mode === 'clarify') {
    return {
      mode,
      stepId: step.id,
      title: `Checklist — ${step.title}`,
      body: `Offline Step Helper (Demo): Before marking this step done, verify you have completed every part of "${step.title}", allow ~${durationHint}, and double-check safety/readiness before moving to the next card.`,
      isDemoOffline: true,
    };
  }

  return {
    mode,
    stepId: step.id,
    title: `Step Breakdown — ${step.title}`,
    body: `Offline Step Helper (Demo): "${step.title}" is part of ${workspaceTitle} (${durationHint}). ${step.detail} Tip: Use the timer or inline Edit button if you want to adapt the wording to your setup.`,
    isDemoOffline: true,
  };
}
