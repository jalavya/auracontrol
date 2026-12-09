import { z } from 'zod';
import {
  AgentResponseSchema,
  HealthResponseSchema,
  type AgentRequest,
  type AgentResponse,
  type HealthResponse,
} from './agentSchema';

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
          ? 'Server returned unreadable data. Demo Mode remains available.'
          : `Request failed with status ${String(response.status)}.`,
        { status: response.status },
      );
    }

    if (!response.ok) {
      const serverErr = ServerErrorSchema.safeParse(rawJson);
      const message =
        response.status === 429
          ? 'Rate limit reached. Please wait a moment or use Demo Mode.'
          : response.status === 502
            ? 'AI service is unavailable or not configured. Switched to Demo Mode fallback.'
            : serverErr.success
              ? serverErr.data.error
              : `Request failed with status ${String(response.status)}.`;
      throw new ApiClientError(message, { status: response.status });
    }

    const parsed = schema.safeParse(rawJson);
    if (!parsed.success) {
      throw new ApiClientError('Server response did not match the expected agent schema.');
    }
    return parsed.data;
  } catch (error) {
    if (error instanceof ApiClientError) {
      throw error;
    }
    if (wasTimeout()) {
      throw new ApiClientError('AI request timed out. You can retry or use Demo Mode.', {
        isTimeout: true,
      });
    }
    if (options.signal?.aborted || (error instanceof DOMException && error.name === 'AbortError')) {
      throw new ApiClientError('Request cancelled.', { isCancelled: true });
    }
    throw new ApiClientError('Network error reaching /api/agent. Demo Mode remains active.');
  } finally {
    cleanup();
  }
}

export async function sendAgentMessage(
  payload: AgentRequest,
  options?: { signal?: AbortSignal; timeoutMs?: number },
): Promise<AgentResponse> {
  return requestJson(
    '/api/agent',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    AgentResponseSchema,
    options,
  );
}

export async function fetchApiHealth(
  options?: { signal?: AbortSignal; timeoutMs?: number },
): Promise<HealthResponse> {
  return requestJson('/api/health', { method: 'GET' }, HealthResponseSchema, options);
}
