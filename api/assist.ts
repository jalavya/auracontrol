import { AssistRequestSchema, type AssistRequest, type AssistResponse } from '../src/lib/schemas';
import { createApiHandler, type HandlerEnv } from './_lib/handler';
import type { GeminiService } from './_lib/gemini';
import type { RateLimiter } from './_lib/rateLimit';

export interface AssistHandlerDeps {
  geminiService?: GeminiService;
  rateLimiter?: RateLimiter;
  clock?: () => number;
  env?: HandlerEnv;
}

export function createAssistHandler(deps: AssistHandlerDeps = {}): (request: Request) => Promise<Response> {
  return createApiHandler<AssistRequest, AssistResponse>({
    method: 'POST',
    schema: AssistRequestSchema,
    geminiService: deps.geminiService,
    rateLimiter: deps.rateLimiter,
    clock: deps.clock,
    env: deps.env,
    async execute({ input, gemini }) {
      if (!gemini) {
        throw new Error('Gemini service is not configured.');
      }
      return gemini.generateAssist(input);
    },
  });
}

const defaultHandler = createAssistHandler();

export default {
  fetch: defaultHandler,
};
