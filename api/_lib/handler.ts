import type { z } from 'zod';
import { createGeminiService, createSdkGeminiClient, type GeminiService } from './gemini';
import { createInMemoryRateLimiter, type RateLimiter } from './rateLimit';

export const MAX_REQUEST_BODY_BYTES = 8 * 1024;

export interface HandlerEnv {
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  APP_ORIGIN?: string;
}

export interface HandlerDependencies<TInput, TOutput> {
  method: 'GET' | 'POST';
  schema?: z.ZodType<TInput>;
  rateLimiter?: RateLimiter;
  clock?: () => number;
  env?: HandlerEnv;
  geminiService?: GeminiService;
  execute: (ctx: {
    input: TInput;
    env: HandlerEnv;
    gemini: GeminiService | null;
  }) => TOutput | Promise<TOutput>;
}

const defaultRateLimiter = createInMemoryRateLimiter();

function jsonResponse(body: unknown, status: number, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...extraHeaders,
    },
  });
}

function normalizeOrigin(origin: string): string {
  return origin.trim().replace(/\/+$/, '');
}

function extractClientKey(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  return 'local-client';
}

function resolveEnv(override?: HandlerEnv): HandlerEnv {
  if (override) return override;
  return {
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GEMINI_MODEL: process.env.GEMINI_MODEL,
    APP_ORIGIN: process.env.APP_ORIGIN,
  };
}

function resolveGeminiService(env: HandlerEnv, injected?: GeminiService): GeminiService | null {
  if (injected) return injected;
  const apiKey = env.GEMINI_API_KEY?.trim();
  const model = env.GEMINI_MODEL?.trim();
  if (!apiKey || !model) {
    return null;
  }
  return createGeminiService({
    client: createSdkGeminiClient(apiKey),
    model,
  });
}

export function createApiHandler<TInput = undefined, TOutput = unknown>(
  deps: HandlerDependencies<TInput, TOutput>,
): (request: Request) => Promise<Response> {
  const limiter = deps.rateLimiter ?? defaultRateLimiter;
  const clock = deps.clock ?? (() => Date.now());

  return async (request: Request): Promise<Response> => {
    // 1. Method check (POST only for mutation/AI endpoints; GET for health)
    if (request.method !== deps.method) {
      return jsonResponse({ error: 'Method not allowed.' }, 405, { Allow: deps.method });
    }

    const env = resolveEnv(deps.env);
    let parsedInput = undefined as TInput;

    if (deps.method === 'POST') {
      // 2. JSON content type check
      const contentType = request.headers.get('content-type') ?? '';
      const mediaType = contentType.split(';')[0]?.trim().toLowerCase();
      if (mediaType !== 'application/json') {
        return jsonResponse({ error: 'Unsupported content type.' }, 415);
      }

      // 3. Body size check (<= 8 KB)
      const declaredLength = request.headers.get('content-length');
      if (declaredLength !== null) {
        const parsedLength = Number(declaredLength);
        if (Number.isFinite(parsedLength) && parsedLength > MAX_REQUEST_BODY_BYTES) {
          return jsonResponse({ error: 'Request payload is too large.' }, 413);
        }
      }

      let rawBody: string;
      try {
        rawBody = await request.text();
      } catch {
        return jsonResponse({ error: 'Unable to read request body.' }, 400);
      }

      const byteLength = new TextEncoder().encode(rawBody).byteLength;
      if (byteLength > MAX_REQUEST_BODY_BYTES) {
        return jsonResponse({ error: 'Request payload is too large.' }, 413);
      }

      // 4. Origin check against APP_ORIGIN when set
      const configuredOrigin = env.APP_ORIGIN?.trim();
      if (configuredOrigin) {
        const requestOrigin = request.headers.get('origin');
        if (!requestOrigin || normalizeOrigin(requestOrigin) !== normalizeOrigin(configuredOrigin)) {
          return jsonResponse({ error: 'Forbidden origin.' }, 403);
        }
      }

      // 5. JSON parse + strict zod validation
      let rawJson: unknown;
      try {
        rawJson = JSON.parse(rawBody);
      } catch {
        return jsonResponse({ error: 'Invalid JSON payload.' }, 400);
      }

      if (deps.schema) {
        const validated = deps.schema.safeParse(rawJson);
        if (!validated.success) {
          return jsonResponse({ error: 'Invalid request parameters.' }, 400);
        }
        parsedInput = validated.data;
      }
    } else {
      // Origin check on GET when APP_ORIGIN is set and Origin header is supplied
      const configuredOrigin = env.APP_ORIGIN?.trim();
      const requestOrigin = request.headers.get('origin');
      if (configuredOrigin && requestOrigin) {
        if (normalizeOrigin(requestOrigin) !== normalizeOrigin(configuredOrigin)) {
          return jsonResponse({ error: 'Forbidden origin.' }, 403);
        }
      }
    }

    // 6. Rate limit check
    const decision = limiter.checkAndConsume(extractClientKey(request), clock());
    if (!decision.allowed) {
      return jsonResponse(
        { error: 'Rate limit exceeded. Please try again later.' },
        429,
        { 'Retry-After': String(decision.retryAfterSeconds) },
      );
    }

    // 7. Execute handler
    try {
      const gemini = resolveGeminiService(env, deps.geminiService);
      const output = await deps.execute({ input: parsedInput, env, gemini });
      return jsonResponse(output, 200);
    } catch {
      return jsonResponse({ error: 'Upstream AI service unavailable or returned invalid data.' }, 502);
    }
  };
}
