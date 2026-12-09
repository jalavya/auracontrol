import { IntentRequestSchema, type IntentRequest, type IntentResponse } from '../src/lib/schemas';
import { createApiHandler, type HandlerEnv } from './_lib/handler';
import type { GeminiService } from './_lib/gemini';
import type { RateLimiter } from './_lib/rateLimit';

export interface IntentHandlerDeps {
  geminiService?: GeminiService;
  rateLimiter?: RateLimiter;
  clock?: () => number;
  env?: HandlerEnv;
}

export function createIntentHandler(deps: IntentHandlerDeps = {}): (request: Request) => Promise<Response> {
  return createApiHandler<IntentRequest, IntentResponse>({
    method: 'POST',
    schema: IntentRequestSchema,
    geminiService: deps.geminiService,
    rateLimiter: deps.rateLimiter,
    clock: deps.clock,
    env: deps.env,
    async execute({ input, gemini }) {
      if (!gemini) {
        throw new Error('Gemini service is not configured.');
      }
      return gemini.generateIntent(input);
    },
  });
}

const defaultHandler = createIntentHandler();

export default {
  fetch: defaultHandler,
};
