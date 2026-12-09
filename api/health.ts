import { HealthResponseSchema, type HealthResponse } from '../src/lib/agentSchema';
import { createApiHandler, type HandlerEnv } from './_lib/handler';
import type { RateLimiter } from './_lib/rateLimit';

export interface HealthHandlerDeps {
  rateLimiter?: RateLimiter;
  clock?: () => number;
  env?: HandlerEnv;
}

export function createHealthHandler(
  deps: HealthHandlerDeps = {},
): (request: Request) => Promise<Response> {
  return createApiHandler<undefined, HealthResponse>({
    method: 'GET',
    rateLimiter: deps.rateLimiter,
    clock: deps.clock,
    env: deps.env,
    execute({ env }) {
      const geminiConfigured = Boolean(env.GEMINI_API_KEY?.trim());
      const modelConfigured = Boolean(env.GEMINI_MODEL?.trim());
      const appOriginConfigured = Boolean(env.APP_ORIGIN?.trim());
      return HealthResponseSchema.parse({
        ok: true,
        geminiConfigured,
        modelConfigured,
        appOriginConfigured,
      });
    },
  });
}

const defaultHandler = createHealthHandler();

export default {
  fetch: defaultHandler,
};
