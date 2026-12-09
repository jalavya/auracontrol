import { useRef, useState, type ReactElement, type SyntheticEvent } from 'react';
import { Loader2, Sparkles, XCircle } from 'lucide-react';
import { ApiClientError, generatePlanFromGoal } from '../lib/apiClient';
import {
  MAX_GENERATED_STEPS,
  MAX_INTENT_LENGTH,
  MIN_GENERATED_STEPS,
  type LanguageCode,
  type Workspace,
} from '../lib/schemas';

const SAMPLE_PROMPTS: ReadonlyArray<{ label: string; goal: string; language: LanguageCode; stepCount: number }> = [
  {
    label: 'Pour-over coffee (EN)',
    goal: 'Brew a clean pour-over coffee using a V60 dripper and freshly ground beans',
    language: 'en',
    stepCount: 5,
  },
  {
    label: 'Bike tire patch (EN)',
    goal: 'Fix a punctured bicycle inner tube safely with tire levers and a patch kit',
    language: 'en',
    stepCount: 6,
  },
  {
    label: 'Masala chai (HI)',
    goal: 'अदरक और इलायची के साथ दो कप मसाला चाय बनाने की आसान विधि बताएं',
    language: 'hi',
    stepCount: 5,
  },
];

export interface GoalFormProps {
  onWorkspaceCreated: (workspace: Workspace) => void;
  onFallbackToSample: () => void;
}

export function GoalForm({
  onWorkspaceCreated,
  onFallbackToSample,
}: GoalFormProps): ReactElement {
  const [goal, setGoal] = useState('');
  const [stepCount, setStepCount] = useState(5);
  const [language, setLanguage] = useState<LanguageCode>('en');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const handleSubmit = async (event: SyntheticEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    const trimmed = goal.trim();
    if (trimmed.length < 3) {
      setErrorMsg('Please enter a goal of at least 3 characters.');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setErrorMsg(null);

    try {
      const workspace = await generatePlanFromGoal(
        { goal: trimmed, stepCount, language },
        { signal: controller.signal },
      );
      onWorkspaceCreated(workspace);
    } catch (err) {
      if (err instanceof ApiClientError && err.isCancelled) {
        setErrorMsg('Plan generation cancelled.');
      } else {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Unable to generate plan right now. You can load a Demo Mode sample instead.',
        );
      }
    } finally {
      setLoading(false);
    }
  };

  const handleCancel = (): void => {
    abortRef.current?.abort();
    abortRef.current = null;
  };

  return (
    <section
      aria-labelledby="goal-form-heading"
      className="aura-surface rounded-2xl p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 shrink-0" aria-hidden="true" />
          <h2 id="goal-form-heading" className="text-base font-bold">
            Create AI Plan from Goal
          </h2>
        </div>
        <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
          Goal text is sent to Gemini on the server.
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2" aria-label="Sample goal prompts">
        <span className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
          Try prompt:
        </span>
        {SAMPLE_PROMPTS.map((sample) => (
          <button
            key={sample.label}
            type="button"
            disabled={loading}
            onClick={() => {
              setGoal(sample.goal);
              setLanguage(sample.language);
              setStepCount(sample.stepCount);
              setErrorMsg(null);
            }}
            className="aura-btn-secondary min-h-11 rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            {sample.label}
          </button>
        ))}
      </div>

      <form
        onSubmit={(event) => {
          void handleSubmit(event);
        }}
        className="space-y-3"
      >
        <div className="space-y-1.5">
          <label htmlFor="goal-input" className="block text-sm font-semibold">
            What do you want to accomplish?
          </label>
          <textarea
            id="goal-input"
            rows={2}
            value={goal}
            maxLength={MAX_INTENT_LENGTH}
            disabled={loading}
            placeholder="e.g., Repot a root-bound houseplant without damaging roots"
            onChange={(event) => {
              setGoal(event.target.value);
            }}
            className="aura-surface w-full rounded-xl px-3.5 py-2 text-base"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <label htmlFor="goal-steps" className="block text-sm font-semibold">
              Steps ({String(stepCount)})
            </label>
            <input
              id="goal-steps"
              type="range"
              min={MIN_GENERATED_STEPS}
              max={MAX_GENERATED_STEPS}
              value={stepCount}
              disabled={loading}
              onChange={(event) => {
                setStepCount(Number(event.target.value));
              }}
              className="w-full min-h-11 cursor-pointer"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="goal-language" className="block text-sm font-semibold">
              Plan Language
            </label>
            <select
              id="goal-language"
              value={language}
              disabled={loading}
              onChange={(event) => {
                setLanguage(event.target.value as LanguageCode);
              }}
              className="aura-surface min-h-11 w-full rounded-xl px-3 py-2 text-sm font-medium"
            >
              <option value="en">English (en)</option>
              <option value="hi">Hindi (hi)</option>
            </select>
          </div>
        </div>

        {errorMsg ? (
          <div
            role="alert"
            className="rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 border text-sm"
            style={{
              backgroundColor: 'var(--status-error-bg)',
              color: 'var(--status-error-text)',
              borderColor: 'var(--border-color)',
            }}
          >
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={onFallbackToSample}
              className="aura-btn-secondary min-h-11 rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer"
            >
              Load Demo Sample
            </button>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="submit"
            disabled={loading}
            className="aura-btn-primary min-h-11 inline-flex items-center gap-2 rounded-xl px-5 py-2 text-sm font-semibold cursor-pointer disabled:opacity-60"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Generating Plan...
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                Generate Plan
              </>
            )}
          </button>

          {loading ? (
            <button
              type="button"
              onClick={handleCancel}
              className="aura-btn-secondary min-h-11 inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold cursor-pointer"
            >
              <XCircle className="h-4 w-4" aria-hidden="true" />
              Cancel
            </button>
          ) : null}
        </div>
      </form>
    </section>
  );
}
