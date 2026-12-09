import { z } from 'zod';
import {
  AssistResponseSchema,
  HealthResponseSchema,
  IntentResponseSchema,
  WorkspaceSchema,
  type AssistRequest,
  type AssistResponse,
  type HealthResponse,
  type IntentRequest,
  type Workspace,
} from './schemas';

export const DEFAULT_CLIENT_TIMEOUT_MS = 22_000;

export class ApiClientError extends Error {
  readonly status: number;
  readonly isTimeout: boolean;
  readonly isCancelled: boolean;

  constructor(
    message: string,
    options: { status?: number; isTimeout?: boolean; isCancelled?: boolean } = {},
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.status = options.status ?? 0;
    this.isTimeout = options.isTimeout ?? false;
    this.isCancelled = options.isCancelled ?? false;
  }
}

const ServerErrorSchema = z.object({ error: z.string() });

function combineSignals(
  callerSignal: AbortSignal | undefined,
  timeoutMs: number,
): { signal: AbortSignal; cleanup: () => void; wasTimeout: () => boolean } {
  const controller = new AbortController();
  let timedOut = false;

  const timer = globalThis.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const onCallerAbort = (): void => {
    controller.abort();
  };

  if (callerSignal) {
    if (callerSignal.aborted) {
      controller.abort();
    } else {
      callerSignal.addEventListener('abort', onCallerAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    wasTimeout: () => timedOut,
    cleanup: () => {
      globalThis.clearTimeout(timer);
      if (callerSignal) {
        callerSignal.removeEventListener('abort', onCallerAbort);
      }
    },
  };
}

async function requestJson<T>(
  url: string,
  init: RequestInit,
  schema: z.ZodType<T>,
  options: { signal?: AbortSignal; timeoutMs?: number } = {},
): Promise<T> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_CLIENT_TIMEOUT_MS;
  const { signal, cleanup, wasTimeout } = combineSignals(options.signal, timeoutMs);

  try {
    const response = await fetch(url, {
      ...init,
      signal,
    });

    let rawJson: unknown;
    try {
      rawJson = await response.json();
    } catch {
      throw new ApiClientError(
        response.ok
          ? 'The server returned an unreadable response. Please try Demo Mode.'
          : `Request failed with status ${String(response.status)}.`,
        { status: response.status },
      );
    }

    if (!response.ok) {
      const serverErr = ServerErrorSchema.safeParse(rawJson);
      const message =
        response.status === 429
          ? 'Too many AI requests right now. Please wait a bit or switch to a Demo Mode workspace.'
          : response.status === 502
            ? 'The AI service is unavailable or not configured here. You can continue using Demo Mode.'
            : serverErr.success
              ? serverErr.data.error
              : `Request failed with status ${String(response.status)}.`;
      throw new ApiClientError(message, { status: response.status });
    }

    const parsed = schema.safeParse(rawJson);
    if (!parsed.success) {
      throw new ApiClientError('Server response did not match the expected format.');
    }
    return parsed.data;
  } catch (error) {
    if (error instanceof ApiClientError) {
      throw error;
    }
    if (wasTimeout()) {
      throw new ApiClientError('The AI request timed out. You can retry or use Demo Mode.', {
        isTimeout: true,
      });
    }
    if (options.signal?.aborted || (error instanceof DOMException && error.name === 'AbortError')) {
      throw new ApiClientError('Request cancelled.', { isCancelled: true });
    }
    throw new ApiClientError(
      'Network error reaching the AI endpoint. Demo Mode remains fully available.',
    );
  } finally {
    cleanup();
  }
}

export async function generatePlanFromGoal(
  payload: IntentRequest,
  options?: { signal?: AbortSignal; timeoutMs?: number },
): Promise<Workspace> {
  const generated = await requestJson(
    '/api/intent',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    IntentResponseSchema,
    options,
  );

  const uniqueId = `plan-${Date.now().toString(36)}`;
  return WorkspaceSchema.parse({
    id: uniqueId,
    title: generated.title,
    goal: generated.goal,
    category: generated.category,
    language: generated.language,
    isDemo: false,
    steps: generated.steps,
  });
}

export async function requestStepAssist(
  payload: AssistRequest,
  options?: { signal?: AbortSignal; timeoutMs?: number },
): Promise<AssistResponse> {
  return requestJson(
    '/api/assist',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    AssistResponseSchema,
    options,
  );
}

export async function fetchApiHealth(
  options?: { signal?: AbortSignal; timeoutMs?: number },
): Promise<HealthResponse> {
  return requestJson(
    '/api/health',
    { method: 'GET' },
    HealthResponseSchema,
    options,
  );
}
