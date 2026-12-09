/**
 * Shared serverless handler factory enforcing strict defense-in-depth checks in fixed order:
 * method -> content type -> body byte limit -> Origin -> strict zod -> rate limit -> execution.
 * Why: Guarantees uniform HTTP status codes, generic error messages, and cached Gemini SDK
 * client reuse across /api/agent and /api/health without duplicating boundary checks.
 */
import type { z } from 'zod';
import { createGeminiService, createSdkGeminiClient, type GeminiService } from './gemini';
import { createInMemoryRateLimiter, type RateLimiter } from './rateLimit';

const KB = 1024;
const MAX_REQUEST_BODY_BYTES = 8 * KB;
const MAX_CACHED_SERVICES = 4;

const HTTP_STATUS_OK = 200;
const HTTP_STATUS_BAD_REQUEST = 400;
const HTTP_STATUS_FORBIDDEN = 403;
const HTTP_STATUS_METHOD_NOT_ALLOWED = 405;
const HTTP_STATUS_PAYLOAD_TOO_LARGE = 413;
const HTTP_STATUS_UNSUPPORTED_MEDIA_TYPE = 415;
const HTTP_STATUS_TOO_MANY_REQUESTS = 429;
const HTTP_STATUS_BAD_GATEWAY = 502;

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
const cachedServices = new Map<string, GeminiService>();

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

function isOriginAllowed(
  request: Request,
  configuredOrigin: string | undefined,
  requireOriginHeader: boolean,
): boolean {
  const trimmedConfig = configuredOrigin?.trim();
  if (!trimmedConfig) {
    return true;
  }
  const requestOrigin = request.headers.get('origin');
  if (!requestOrigin) {
    return !requireOriginHeader;
  }
  return normalizeOrigin(requestOrigin) === normalizeOrigin(trimmedConfig);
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

  const cacheKey = `${apiKey}\0${model}`;
  const existing = cachedServices.get(cacheKey);
  if (existing) {
    return existing;
  }

  const created = createGeminiService({
    client: createSdkGeminiClient(apiKey),
    model,
  });
  if (cachedServices.size >= MAX_CACHED_SERVICES) {
    cachedServices.clear();
  }
  cachedServices.set(cacheKey, created);
  return created;
}

async function parseAndValidatePostBody<TInput>(
  request: Request,
  env: HandlerEnv,
  schema?: z.ZodType<TInput>,
): Promise<{ ok: true; data: TInput } | { ok: false; response: Response }> {
  // 2. JSON content type check
  const contentType = request.headers.get('content-type') ?? '';
  const mediaType = contentType.split(';')[0]?.trim().toLowerCase();
  if (mediaType !== 'application/json') {
    return {
      ok: false,
      response: jsonResponse({ error: 'Unsupported content type.' }, HTTP_STATUS_UNSUPPORTED_MEDIA_TYPE),
    };
  }

  // 3. Body size check (<= 8 KB)
  const declaredLength = request.headers.get('content-length');
  if (declaredLength !== null) {
    const parsedLength = Number(declaredLength);
    if (Number.isFinite(parsedLength) && parsedLength > MAX_REQUEST_BODY_BYTES) {
      return {
        ok: false,
        response: jsonResponse({ error: 'Request payload is too large.' }, HTTP_STATUS_PAYLOAD_TOO_LARGE),
      };
    }
  }

  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return {
      ok: false,
      response: jsonResponse({ error: 'Unable to read request body.' }, HTTP_STATUS_BAD_REQUEST),
    };
  }

  if (new TextEncoder().encode(rawBody).byteLength > MAX_REQUEST_BODY_BYTES) {
    return {
      ok: false,
      response: jsonResponse({ error: 'Request payload is too large.' }, HTTP_STATUS_PAYLOAD_TOO_LARGE),
    };
  }

  // 4. Origin check against APP_ORIGIN when set
  if (!isOriginAllowed(request, env.APP_ORIGIN, true)) {
    return {
      ok: false,
      response: jsonResponse({ error: 'Forbidden origin.' }, HTTP_STATUS_FORBIDDEN),
    };
  }

  // 5. JSON parse + strict zod validation
  let rawJson: unknown;
  try {
    rawJson = JSON.parse(rawBody);
  } catch {
    return {
      ok: false,
      response: jsonResponse({ error: 'Invalid JSON payload.' }, HTTP_STATUS_BAD_REQUEST),
    };
  }

  if (!schema) {
    return { ok: true, data: undefined as TInput };
  }

  const validated = schema.safeParse(rawJson);
  if (!validated.success) {
    return {
      ok: false,
      response: jsonResponse({ error: 'Invalid request parameters.' }, HTTP_STATUS_BAD_REQUEST),
    };
  }

  return { ok: true, data: validated.data };
}

export function createApiHandler<TInput = undefined, TOutput = unknown>(
  deps: HandlerDependencies<TInput, TOutput>,
): (request: Request) => Promise<Response> {
  const limiter = deps.rateLimiter ?? defaultRateLimiter;
  const clock = deps.clock ?? (() => Date.now());

  return async (request: Request): Promise<Response> => {
    // 1. Method check (POST only for AI endpoint; GET for health)
    if (request.method !== deps.method) {
      return jsonResponse({ error: 'Method not allowed.' }, HTTP_STATUS_METHOD_NOT_ALLOWED, {
        Allow: deps.method,
      });
    }

    const env = resolveEnv(deps.env);
    let parsedInput = undefined as TInput;

    if (deps.method === 'POST') {
      const postResult = await parseAndValidatePostBody(request, env, deps.schema);
      if (!postResult.ok) {
        return postResult.response;
      }
      parsedInput = postResult.data;
    } else if (!isOriginAllowed(request, env.APP_ORIGIN, false)) {
      return jsonResponse({ error: 'Forbidden origin.' }, HTTP_STATUS_FORBIDDEN);
    }

    // 6. Rate limit check
    const decision = limiter.checkAndConsume(extractClientKey(request), clock());
    if (!decision.allowed) {
      return jsonResponse(
        { error: 'Rate limit exceeded. Please try again later.' },
        HTTP_STATUS_TOO_MANY_REQUESTS,
        { 'Retry-After': String(decision.retryAfterSeconds) },
      );
    }

    // 7. Execute handler
    try {
      const gemini = resolveGeminiService(env, deps.geminiService);
      const output = await deps.execute({ input: parsedInput, env, gemini });
      return jsonResponse(output, HTTP_STATUS_OK);
    } catch {
      return jsonResponse(
        { error: 'Upstream AI service unavailable or returned invalid data.' },
        HTTP_STATUS_BAD_GATEWAY,
      );
    }
  };
}
